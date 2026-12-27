use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use argon2::Argon2;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use rand::{rngs::OsRng, RngCore};
use serde::{Deserialize, Serialize};

pub const MAGIC: &[u8; 6] = b"FOLIO1";
pub const ARCHIVE_VERSION: u8 = 1;
pub const FLAG_PLAIN: u8 = 0;
pub const FLAG_ENCRYPTED: u8 = 1;
pub const SALT_LEN: usize = 16;
pub const NONCE_LEN: usize = 12;
const KEY_LEN: usize = 32;
const GCM_TAG_LEN: usize = 16;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LockState {
    pub enabled: bool,
    pub auto_lock_minutes: i64,
}

fn derive_key(passphrase: &str, salt: &[u8]) -> Result<[u8; KEY_LEN], String> {
    let mut key = [0u8; KEY_LEN];
    Argon2::default()
        .hash_password_into(passphrase.as_bytes(), salt, &mut key)
        .map_err(|e| format!("Key derivation failed: {e}"))?;
    Ok(key)
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn encode_folio_archive(
    sqlite_bytes: &[u8],
    passphrase: Option<&str>,
) -> Result<Vec<u8>, String> {
    let active_pass = passphrase.filter(|p| !p.is_empty());
    match active_pass {
        None => {
            let mut out = Vec::with_capacity(8 + sqlite_bytes.len());
            out.extend_from_slice(MAGIC);
            out.push(ARCHIVE_VERSION);
            out.push(FLAG_PLAIN);
            out.extend_from_slice(sqlite_bytes);
            Ok(out)
        }
        Some(pass) => {
            let mut salt = [0u8; SALT_LEN];
            let mut nonce = [0u8; NONCE_LEN];
            OsRng.fill_bytes(&mut salt);
            OsRng.fill_bytes(&mut nonce);

            let key = derive_key(pass, &salt)?;
            let cipher = Aes256Gcm::new_from_slice(&key)
                .map_err(|e| format!("Cipher init failed: {e}"))?;
            let ciphertext = cipher
                .encrypt(Nonce::from_slice(&nonce), sqlite_bytes)
                .map_err(|e| format!("Archive encryption failed: {e}"))?;

            let mut out = Vec::with_capacity(8 + SALT_LEN + NONCE_LEN + ciphertext.len());
            out.extend_from_slice(MAGIC);
            out.push(ARCHIVE_VERSION);
            out.push(FLAG_ENCRYPTED);
            out.extend_from_slice(&salt);
            out.extend_from_slice(&nonce);
            out.extend_from_slice(&ciphertext);
            Ok(out)
        }
    }
}

pub fn decode_folio_archive(
    archive_bytes: &[u8],
    passphrase: Option<&str>,
) -> Result<Vec<u8>, String> {
    if archive_bytes.len() < 8 {
        return Err("Invalid Folio archive: file is too short".to_string());
    }
    if &archive_bytes[0..6] != MAGIC {
        return Err("Invalid Folio archive: missing FOLIO1 header".to_string());
    }
    if archive_bytes[6] != ARCHIVE_VERSION {
        return Err(format!(
            "Unsupported Folio archive version: {}",
            archive_bytes[6]
        ));
    }
    match archive_bytes[7] {
        FLAG_PLAIN => Ok(archive_bytes[8..].to_vec()),
        FLAG_ENCRYPTED => {
            let header_len = 8 + SALT_LEN + NONCE_LEN;
            if archive_bytes.len() < header_len + GCM_TAG_LEN {
                return Err("Invalid Folio archive: truncated encrypted payload".to_string());
            }
            let pass = passphrase
                .filter(|p| !p.is_empty())
                .ok_or_else(|| "Passphrase required to open encrypted Folio archive".to_string())?;
            let salt = &archive_bytes[8..8 + SALT_LEN];
            let nonce = &archive_bytes[8 + SALT_LEN..header_len];
            let ciphertext = &archive_bytes[header_len..];

            let key = derive_key(pass, salt)?;
            let cipher = Aes256Gcm::new_from_slice(&key)
                .map_err(|e| format!("Cipher init failed: {e}"))?;
            cipher
                .decrypt(Nonce::from_slice(nonce), ciphertext)
                .map_err(|_| "Incorrect passphrase or corrupted archive".to_string())
        }
        flag => Err(format!("Invalid Folio archive encryption flag: {flag}")),
    }
}

pub fn hash_passphrase(passphrase: &str) -> Result<(String, String), String> {
    if passphrase.is_empty() {
        return Err("Passphrase cannot be empty".to_string());
    }
    let mut salt = [0u8; SALT_LEN];
    OsRng.fill_bytes(&mut salt);
    let key = derive_key(passphrase, &salt)?;
    Ok((BASE64.encode(salt), BASE64.encode(key)))
}

pub fn verify_passphrase(passphrase: &str, salt_b64: &str, verifier_b64: &str) -> bool {
    let Ok(salt) = BASE64.decode(salt_b64) else {
        return false;
    };
    let Ok(expected) = BASE64.decode(verifier_b64) else {
        return false;
    };
    if salt.len() < 8 || expected.len() != KEY_LEN {
        return false;
    }
    let Ok(derived) = derive_key(passphrase, &salt) else {
        return false;
    };
    constant_time_eq(&derived, &expected)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_local_lock_argon2_verify() {
        let (salt_b64, verifier_b64) =
            hash_passphrase("482910-folio").expect("hash_passphrase should succeed");
        assert!(!salt_b64.is_empty());
        assert!(!verifier_b64.is_empty());
        assert!(verify_passphrase("482910-folio", &salt_b64, &verifier_b64));
        assert!(!verify_passphrase("wrong-pin", &salt_b64, &verifier_b64));
        assert!(!verify_passphrase("482910-folio", "bad-salt", &verifier_b64));
    }

    #[test]
    fn test_folio_envelope_plain_and_encrypted() {
        let payload = b"SQLite format 3\0test payload bytes";
        let plain = encode_folio_archive(payload, None).expect("plain encode");
        assert_eq!(&plain[0..6], MAGIC);
        assert_eq!(plain[6], ARCHIVE_VERSION);
        assert_eq!(plain[7], FLAG_PLAIN);
        let decoded_plain = decode_folio_archive(&plain, None).expect("plain decode");
        assert_eq!(decoded_plain, payload);

        let enc = encode_folio_archive(payload, Some("secret-pass")).expect("encrypted encode");
        assert_eq!(&enc[0..6], MAGIC);
        assert_eq!(enc[6], ARCHIVE_VERSION);
        assert_eq!(enc[7], FLAG_ENCRYPTED);
        let decoded_enc = decode_folio_archive(&enc, Some("secret-pass")).expect("encrypted decode");
        assert_eq!(decoded_enc, payload);
        assert!(decode_folio_archive(&enc, None).is_err());
        assert!(decode_folio_archive(&enc, Some("wrong-pass")).is_err());
        assert!(decode_folio_archive(b"NOT_FOLIO", None).is_err());
    }
}
