//! Fixed known-answer checks, so a crypto dependency update that changed
//! the output (and so broke title MACs already stored) would fail here.
//! Expected values come from Python's hmac/hashlib, independent of the
//! Rust crates. All inputs are synthetic.

use emc_notes::{key_id_of, title_mac};

#[test]
fn title_mac_known_answer() {
    assert_eq!(
        title_mac(b"synthetic-test-secret", "CACM-24-04-1000.R2", "deadbeef"),
        "e8af10a4d4a594501d5f8b3f4573664fecdc2cda5e69d8712eb52a7c447cee97"
    );
}

#[test]
fn key_id_known_answer() {
    assert_eq!(
        key_id_of(b"synthetic-spki"),
        "b3699f95e45cff856bb198f2560730d5"
    );
}
