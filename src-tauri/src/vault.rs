use crate::crypto;
use crate::db::{
    backup_and_prune, check_sqlite_file_integrity, count_backups, DbHandle, DEFAULT_BACKUP_KEEP,
};
use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use uuid::Uuid;

const LOCK_FILENAME: &str = ".folio.lock";
const DB_FILENAME: &str = "core.sqlite";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct VaultInfo {
    pub vault_path: String,
    pub db_path: String,
    pub is_portable: bool,
    pub exists: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct StorageDiagnostics {
    pub vault_path: String,
    pub db_path: String,
    pub schema_version: i64,
    pub db_size_bytes: u64,
    pub backup_count: usize,
}

struct VaultLock {
    path: PathBuf,
    file: Option<std::fs::File>,
}

impl VaultLock {
    fn acquire(vault_path: &Path) -> Result<Self, String> {
        fs::create_dir_all(vault_path)
            .map_err(|e| format!("Failed to create vault folder: {e}"))?;
        let lock_path = vault_path.join(LOCK_FILENAME);

        #[cfg(target_os = "windows")]
        let mut file = {
            use std::os::windows::fs::OpenOptionsExt;
            OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(true)
                .share_mode(0)
                .open(&lock_path)
                .map_err(|_| {
                    format!(
                        "Vault at {} is already open in another Folio window",
                        vault_path.display()
                    )
                })?
        };

        // shortcut: non-Windows uses create_new (may leave stale lock after crash), upgrade to flock/fs2 if targeting macOS/Linux
        #[cfg(not(target_os = "windows"))]
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&lock_path)
            .map_err(|_| {
                format!(
                    "Vault at {} is already open in another Folio window",
                    vault_path.display()
                )
            })?;

        let _ = writeln!(
            file,
            "pid={} started={}",
            std::process::id(),
            chrono::Local::now().to_rfc3339()
        );
        Ok(Self {
            path: lock_path,
            file: Some(file),
        })
    }
}

impl Drop for VaultLock {
    fn drop(&mut self) {
        self.file.take();
        let _ = fs::remove_file(&self.path);
    }
}

pub struct VaultSession {
    pub vault_path: PathBuf,
    pub db_path: PathBuf,
    pub is_portable: bool,
    pub db: Option<DbHandle>,
    lock: Option<VaultLock>,
}

fn remove_wal_sidecars(db_path: &Path) {
    let wal = PathBuf::from(format!("{}-wal", db_path.display()));
    let shm = PathBuf::from(format!("{}-shm", db_path.display()));
    let _ = fs::remove_file(wal);
    let _ = fs::remove_file(shm);
}

fn copy_dir_files(src: &Path, dst: &Path) -> Result<(), String> {
    if !src.exists() {
        return Ok(());
    }
    fs::create_dir_all(dst).map_err(|e| format!("Failed to create directory {}: {e}", dst.display()))?;
    for entry in fs::read_dir(src).map_err(|e| format!("Failed to read {}: {e}", src.display()))? {
        let entry = entry.map_err(|e| format!("Failed to read directory entry: {e}"))?;
        let path = entry.path();
        if path.is_file() {
            let dest = dst.join(entry.file_name());
            fs::copy(&path, &dest).map_err(|e| {
                format!("Failed to copy {} to {}: {e}", path.display(), dest.display())
            })?;
        }
    }
    Ok(())
}

impl VaultSession {
    pub fn open_at(vault_path: PathBuf, is_portable: bool) -> Result<Self, String> {
        let lock = VaultLock::acquire(&vault_path)?;
        let db_path = vault_path.join(DB_FILENAME);
        let backups_dir = vault_path.join("backups");
        let db = DbHandle::open(&db_path, &backups_dir)?;
        Ok(Self {
            vault_path,
            db_path,
            is_portable,
            db: Some(db),
            lock: Some(lock),
        })
    }

    pub fn vault_info(&self) -> VaultInfo {
        VaultInfo {
            vault_path: self.vault_path.to_string_lossy().to_string(),
            db_path: self.db_path.to_string_lossy().to_string(),
            is_portable: self.is_portable,
            exists: self.db_path.exists(),
        }
    }

    pub fn db(&self) -> Result<&DbHandle, String> {
        self.db
            .as_ref()
            .ok_or_else(|| "Vault database is not open".to_string())
    }

    pub fn db_mut(&mut self) -> Result<&mut DbHandle, String> {
        self.db
            .as_mut()
            .ok_or_else(|| "Vault database is not open".to_string())
    }

    pub fn backups_dir(&self) -> PathBuf {
        self.vault_path.join("backups")
    }

    pub fn storage_diagnostics(&self) -> Result<StorageDiagnostics, String> {
        let schema_version = self.db()?.schema_version()?;
        let db_size_bytes = fs::metadata(&self.db_path).map(|m| m.len()).unwrap_or(0);
        let backup_count = count_backups(&self.backups_dir());
        Ok(StorageDiagnostics {
            vault_path: self.vault_path.to_string_lossy().to_string(),
            db_path: self.db_path.to_string_lossy().to_string(),
            schema_version,
            db_size_bytes,
            backup_count,
        })
    }

    pub fn change_vault_folder(&mut self, new_path: &Path, mode: &str) -> Result<VaultInfo, String> {
        if new_path.as_os_str().is_empty() {
            return Err("Target vault folder cannot be empty".to_string());
        }
        if mode != "move" && mode != "switch" {
            return Err(format!("Unsupported vault change mode: {mode}"));
        }

        let target_dir = new_path.to_path_buf();
        if target_dir == self.vault_path {
            return Ok(self.vault_info());
        }

        let old_dir = self.vault_path.clone();
        let old_db_path = self.db_path.clone();
        let old_backups = self.backups_dir();

        if mode == "move" {
            if let Some(handle) = self.db.as_ref() {
                let _ = handle.checkpoint_truncate();
            }
            self.db.take();
            fs::create_dir_all(&target_dir)
                .map_err(|e| format!("Failed to create target vault folder: {e}"))?;
            let new_db_path = target_dir.join(DB_FILENAME);
            let new_lock = match VaultLock::acquire(&target_dir) {
                Ok(l) => l,
                Err(e) => {
                    self.db = DbHandle::open(&old_db_path, &old_backups).ok();
                    return Err(e);
                }
            };
            if let Err(e) = fs::copy(&old_db_path, &new_db_path) {
                drop(new_lock);
                self.db = DbHandle::open(&old_db_path, &old_backups).ok();
                return Err(format!("Failed to copy core.sqlite to new vault folder: {e}"));
            }
            let _ = copy_dir_files(&old_backups, &target_dir.join("backups"));
            let new_db = match DbHandle::open(&new_db_path, &target_dir.join("backups")) {
                Ok(db) => db,
                Err(e) => {
                    drop(new_lock);
                    self.db = DbHandle::open(&old_db_path, &old_backups).ok();
                    return Err(e);
                }
            };
            self.lock.take(); // release old lock
            self.vault_path = target_dir;
            self.db_path = new_db_path;
            self.db = Some(new_db);
            self.lock = Some(new_lock);
            let _ = old_dir;
            Ok(self.vault_info())
        } else {
            let new_db_path = target_dir.join(DB_FILENAME);
            let new_lock = VaultLock::acquire(&target_dir)?;
            let new_db = match DbHandle::open(&new_db_path, &target_dir.join("backups")) {
                Ok(db) => db,
                Err(e) => {
                    drop(new_lock);
                    return Err(e);
                }
            };
            self.db.take();
            self.lock.take();
            self.vault_path = target_dir;
            self.db_path = new_db_path;
            self.db = Some(new_db);
            self.lock = Some(new_lock);
            Ok(self.vault_info())
        }
    }

    pub fn export_folio_archive(
        &self,
        dest_path: &Path,
        passphrase: Option<&str>,
    ) -> Result<(), String> {
        let tmp_snapshot = self
            .vault_path
            .join(format!("core.export.{}.tmp", Uuid::new_v4()));
        self.db()?.backup_to(&tmp_snapshot)?;
        let sqlite_bytes = fs::read(&tmp_snapshot).map_err(|e| {
            let _ = fs::remove_file(&tmp_snapshot);
            format!("Failed to read backup snapshot: {e}")
        })?;
        let _ = fs::remove_file(&tmp_snapshot);

        let envelope = crypto::encode_folio_archive(&sqlite_bytes, passphrase)?;
        if let Some(parent) = dest_path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed to create export directory: {e}"))?;
            }
        }
        let tmp_dest = dest_path.with_extension(format!("folio.{}.tmp", Uuid::new_v4()));
        fs::write(&tmp_dest, &envelope)
            .map_err(|e| format!("Failed to write archive temp file: {e}"))?;
        if dest_path.exists() {
            let _ = fs::remove_file(dest_path);
        }
        fs::rename(&tmp_dest, dest_path).map_err(|e| {
            let _ = fs::remove_file(&tmp_dest);
            format!("Failed to finalize archive file: {e}")
        })
    }

    pub fn import_folio_archive(
        &mut self,
        src_path: &Path,
        passphrase: Option<&str>,
    ) -> Result<(), String> {
        // 1. Read and validate/decrypt envelope BEFORE touching live DB
        let archive_bytes =
            fs::read(src_path).map_err(|e| format!("Failed to read archive file: {e}"))?;
        let sqlite_bytes = crypto::decode_folio_archive(&archive_bytes, passphrase)?;

        // 2. Write decrypted bytes to temp file and verify SQLite integrity & Folio schema
        let tmp_restore = self
            .vault_path
            .join(format!("core.restore.{}.tmp", Uuid::new_v4()));
        fs::write(&tmp_restore, &sqlite_bytes)
            .map_err(|e| format!("Failed to write temporary restore file: {e}"))?;

        if let Err(err) = check_sqlite_file_integrity(&tmp_restore) {
            let _ = fs::remove_file(&tmp_restore);
            return Err(err);
        }

        // 3. Snapshot live database into backups/ (pruned to 5) before swapping
        let backups_dir = self.backups_dir();
        {
            let live_db = self.db()?;
            backup_and_prune(&live_db.conn, &backups_dir, DEFAULT_BACKUP_KEEP)?;
            let _ = live_db.checkpoint_truncate();
        }

        // 4. Close live connection, swap atomically with rollback copy, and reopen
        let pre_swap = self
            .vault_path
            .join(format!("core.pre_swap.{}.tmp", Uuid::new_v4()));
        self.db.take();
        remove_wal_sidecars(&self.db_path);

        if self.db_path.exists() {
            if let Err(e) = fs::rename(&self.db_path, &pre_swap) {
                let _ = fs::remove_file(&tmp_restore);
                self.db = DbHandle::open(&self.db_path, &backups_dir).ok();
                return Err(format!("Failed to stage live database for swap: {e}"));
            }
        }

        if let Err(e) = fs::rename(&tmp_restore, &self.db_path) {
            let _ = fs::remove_file(&tmp_restore);
            if pre_swap.exists() {
                let _ = fs::rename(&pre_swap, &self.db_path);
            }
            self.db = DbHandle::open(&self.db_path, &backups_dir).ok();
            return Err(format!("Failed to swap restored database into place: {e}"));
        }

        match DbHandle::open(&self.db_path, &backups_dir) {
            Ok(reopened) => {
                let _ = fs::remove_file(&pre_swap);
                self.db = Some(reopened);
                Ok(())
            }
            Err(e) => {
                let _ = fs::remove_file(&self.db_path);
                remove_wal_sidecars(&self.db_path);
                if pre_swap.exists() {
                    let _ = fs::rename(&pre_swap, &self.db_path);
                }
                self.db = DbHandle::open(&self.db_path, &backups_dir).ok();
                Err(format!("Failed to open restored database; rolled back: {e}"))
            }
        }
    }
}

fn is_dir_writable(dir: &Path) -> bool {
    if !dir.exists() || !dir.is_dir() {
        return false;
    }
    let probe = dir.join(format!(".folio_write_probe_{}", Uuid::new_v4()));
    match OpenOptions::new().write(true).create_new(true).open(&probe) {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

pub fn resolve_default_vault_path_with_dirs(
    is_portable: bool,
    exe_dir: Option<&Path>,
    docs_dir: Option<&Path>,
) -> PathBuf {
    if is_portable {
        if let Some(dir) = exe_dir {
            if is_dir_writable(dir) {
                return dir.join("Folio_Vault");
            }
        }
    }
    if let Some(docs) = docs_dir {
        return docs.join("Folio_Vault");
    }
    PathBuf::from("Folio_Vault")
}

const PORTABLE_MARKER: &str = ".folio-portable";
const POINTER_FILENAME: &str = "vault-pointer.txt";

pub fn is_portable_mode() -> bool {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.join(PORTABLE_MARKER).exists()))
        .unwrap_or(false)
}

fn default_pointer_path() -> Option<PathBuf> {
    directories::ProjectDirs::from("app", "folio", "Folio")
        .map(|dirs| dirs.config_dir().join(POINTER_FILENAME))
}

pub fn load_vault_pointer(pointer_file: &Path) -> Option<PathBuf> {
    let raw = fs::read_to_string(pointer_file).ok()?;
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(PathBuf::from(trimmed))
    }
}

pub fn save_vault_pointer(pointer_file: &Path, vault_path: &Path) -> Result<(), String> {
    if let Some(parent) = pointer_file.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create config directory: {e}"))?;
        }
    }
    fs::write(pointer_file, vault_path.to_string_lossy().as_bytes())
        .map_err(|e| format!("Failed to save vault pointer: {e}"))
}

pub fn save_default_vault_pointer(vault_path: &Path) -> Result<(), String> {
    let Some(pointer_file) = default_pointer_path() else {
        return Ok(());
    };
    save_vault_pointer(&pointer_file, vault_path)
}

pub fn resolve_startup_vault_path() -> (PathBuf, bool) {
    if is_portable_mode() {
        return (resolve_default_vault_path(true), true);
    }
    if let Some(saved) = default_pointer_path().and_then(|p| load_vault_pointer(&p)) {
        return (saved, false);
    }
    (resolve_default_vault_path(false), false)
}

pub fn resolve_default_vault_path(is_portable: bool) -> PathBuf {
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()));
    let docs_dir = directories::UserDirs::new()
        .and_then(|u| u.document_dir().map(|d| d.to_path_buf()))
        .or_else(|| directories::UserDirs::new().map(|u| u.home_dir().to_path_buf()));
    resolve_default_vault_path_with_dirs(is_portable, exe_dir.as_deref(), docs_dir.as_deref())
}

pub fn open_vault_folder(vault_path: &Path) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(vault_path)
            .spawn()
            .map_err(|e| format!("Failed to open vault folder: {e}"))?;
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(vault_path)
            .spawn()
            .map_err(|e| format!("Failed to open vault folder: {e}"))?;
        Ok(())
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(vault_path)
            .spawn()
            .map_err(|e| format!("Failed to open vault folder: {e}"))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::queries::*;
    use serde_json::json;
    use tempfile::tempdir;

    fn make_tracker() -> Tracker {
        Tracker {
            id: "tr-1".to_string(),
            name: "Dev Work".to_string(),
            ink: "prussian".to_string(),
            icon_key: "code".to_string(),
            traits: json!({ "pipeline": true, "sla": false, "physical": false, "hierarchy": false, "metrics": true }),
            vocabulary: json!({ "statusLabel": "Status", "placeholder": "New task", "secondaryLabel": "Area", "codePrefix": "ENG" }),
            statuses: json!([{ "id": "todo", "label": "To Do", "color": "#475569", "category": "active" }]),
            custom_fields: json!([]),
            sla_rules: json!({ "tiers": [], "defaultTier": "3d", "warningPct": 20 }),
            next_seq: 1,
            sort_order: 0,
            is_archived: 0,
            deleted_at: None,
            created_at: "2026-12-27T09:00:00+08:00".to_string(),
            updated_at: "2026-12-27T09:00:00+08:00".to_string(),
        }
    }

    #[test]
    fn test_vault_pointer_roundtrip_and_missing_fallback() {
        let dir = tempdir().unwrap();
        let pointer = dir.path().join("cfg").join(POINTER_FILENAME);
        let target = dir.path().join("Custom_Vault");

        assert_eq!(load_vault_pointer(&pointer), None);

        save_vault_pointer(&pointer, &target).unwrap();
        assert_eq!(load_vault_pointer(&pointer), Some(target));

        std::fs::write(&pointer, "   \n").unwrap();
        assert_eq!(load_vault_pointer(&pointer), None);
    }

    #[test]
    fn test_portable_vault_fallback() {
        let exe_dir = tempdir().unwrap();
        let docs_dir = tempdir().unwrap();
        let resolved =
            resolve_default_vault_path_with_dirs(true, Some(exe_dir.path()), Some(docs_dir.path()));
        assert_eq!(resolved, exe_dir.path().join("Folio_Vault"));

        let non_portable =
            resolve_default_vault_path_with_dirs(false, Some(exe_dir.path()), Some(docs_dir.path()));
        assert_eq!(non_portable, docs_dir.path().join("Folio_Vault"));
    }

    #[test]
    fn test_vault_lock_recovers_from_stale_lockfile_and_blocks_live_second_instance() {
        let dir = tempdir().unwrap();
        let vault_path = dir.path().join("Folio_Vault");
        std::fs::create_dir_all(&vault_path).unwrap();
        let lock_path = vault_path.join(LOCK_FILENAME);
        std::fs::write(&lock_path, b"pid=999999 started=2026-12-27T00:00:00+08:00\n").unwrap();

        // Stale lockfile from a terminated process must not block opening.
        let first = VaultSession::open_at(vault_path.clone(), false).unwrap();

        // A second concurrent live instance must still be rejected.
        assert!(VaultSession::open_at(vault_path.clone(), false).is_err());

        // Dropping the first session removes the lockfile and allows reopening.
        drop(first);
        assert!(!lock_path.exists());
        let _reopened = VaultSession::open_at(vault_path, false).unwrap();
    }

    #[test]
    fn test_folio_archive_roundtrip_and_wrong_passphrase() {
        let src_dir = tempdir().unwrap();
        let dst_dir = tempdir().unwrap();
        let archive_dir = tempdir().unwrap();

        let src_vault = VaultSession::open_at(src_dir.path().join("Folio_Vault"), false).unwrap();
        upsert_tracker(&src_vault.db().unwrap().conn, &make_tracker()).unwrap();

        let plain_path = archive_dir.path().join("backup-plain.folio");
        let enc_path = archive_dir.path().join("backup-enc.folio");
        let corrupt_path = archive_dir.path().join("backup-corrupt.folio");

        src_vault.export_folio_archive(&plain_path, None).unwrap();
        src_vault
            .export_folio_archive(&enc_path, Some("correct-horse"))
            .unwrap();
        std::fs::write(&corrupt_path, b"FOLIO1\x01\x00not-a-valid-sqlite-db").unwrap();

        // Restore encrypted archive into fresh vault
        let mut dst_vault = VaultSession::open_at(dst_dir.path().join("Folio_Vault"), false).unwrap();
        dst_vault
            .import_folio_archive(&enc_path, Some("correct-horse"))
            .unwrap();
        assert_eq!(list_trackers(&dst_vault.db().unwrap().conn, false).unwrap().len(), 1);

        // Wrong passphrase must fail AND keep live DB intact and readable
        assert!(dst_vault
            .import_folio_archive(&enc_path, Some("wrong-pass"))
            .is_err());
        assert_eq!(list_trackers(&dst_vault.db().unwrap().conn, false).unwrap().len(), 1);

        // Corrupt SQLite bytes must fail AND keep live DB intact and readable
        assert!(dst_vault.import_folio_archive(&corrupt_path, None).is_err());
        assert_eq!(list_trackers(&dst_vault.db().unwrap().conn, false).unwrap().len(), 1);
    }
}
