# QuickTerm phrase sync (protocol v1)

[English](SYNC.md) · [Русский](SYNC.ru.md)

Goal: press "Send" on one device to get a phrase, type it on another, and all hosts, keys, snippets and rules appear. No accounts, no subscriptions, no servers of our own.

This document describes the protocol for every client (Windows today, others in the future). Reference implementation: `src/sync/index.js`, tests: `test/sync.test.js`.

## How it works

1. The sender generates a random **8-word phrase** (88 bits of entropy).
2. Two values are derived from the phrase: an **address** (the topic name on the server) and an **encryption key**.
3. The sender encrypts the bundle and posts it to that topic.
4. The receiver types the phrase, derives the same address and key, fetches the messages, reassembles and decrypts the bundle.

The server sees only a random-looking address and ciphertext. The address is derived with a one-way function, so the key cannot be recovered from it.

## Phrase

- Word list: **BIP-39 English**, 2048 words, file `src/sync/wordlist-en.txt` (SHA-256 `2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda`). There is no BIP-39 checksum here.
- 8 words, 11 bits each, the first word is the most significant. Together 88 bits = 11 bytes of `entropy`.
- Format: words joined with hyphens, lowercase. On input, spaces, commas and any letter case are accepted. The first 4 letters of a word are enough (they are unique in this list).

## Key derivation

HKDF-SHA256 (RFC 5869), `ikm = entropy` (11 bytes), `salt = "quickterm-sync-v1"` (UTF-8):

| value | info | length |
|---|---|---|
| address | `"id"` | 16 bytes, hex, topic = `"qtsync-" + hex` |
| key | `"key"` | 32 bytes |

Test vector (entropy `00 01 02 03 04 05 06 07 08 09 0a`):

```
phrase  abandon-amount-liar-amount-expire-adjust-cage-candy
topic   qtsync-866a13b3ba81c2591d409932000e001f
key     588641d059286a517675fcb89b190aab2c30150d29351331f3ed2b07e75411f0
```

The values were computed with an independent HKDF implementation in Python.

## Encryption

AES-256-GCM, random 12-byte nonce, AAD = `"quickterm-sync-v1"` (UTF-8). Binary layout:

```
0x01 | nonce (12) | ciphertext | tag (16)
```

Plaintext: UTF-8 JSON. The first byte `0x01` is the format version; a client rejects any other value.

## Bundle (JSON, v = 1)

```json
{
  "v": 1, "created": 1766000000000,
  "hosts":    [{ "id", "name", "host", "port", "user", "password", "keyId", "startSnippet", "os", "color", "group", "tags" }],
  "keys":     [{ "id", "name", "type", "pub", "private", "passphrase" }],
  "snippets": [{ "title", "cmd" }],
  "rules":    [{ "id", "name", "hostId", "type", "srcPort", "dstHost", "dstPort" }],
  "known":    { "host:port": "SHA256:..." }
}
```

- Secrets (`password`, `private`, `passphrase`) are plaintext inside the bundle and protected only by the bundle encryption. The receiving device must re-encrypt them with its local store at once (DPAPI on Windows, Keychain on Apple platforms).
- Hosts whose key is given as a file path (`keyPath`) are sent without the path and without the password: a path means nothing on another device.
- A client accepts only the listed fields and ignores the rest.

## Merge rules

- Records match by `id` (snippets by `title`). An incoming record replaces the local one, new ones are added, and **nothing is deleted**.
- If an incoming host has no password but the local one does, the local password stays.
- Known hosts (`known`): new ones are added, and on a fingerprint mismatch the **local** one stays. Only a person, in the connection dialog, can change a fingerprint.
- Before applying, the client shows how many records are coming and waits for confirmation.

## Transport

Required: [ntfy](https://ntfy.sh) (free, no account, open source, can be self-hosted). The default server is `https://ntfy.sh`; the user may point it at their own.

- Send: `POST {server}/{topic}`, UTF-8 message body, `Content-Type: text/plain`.
- Receive: `GET {server}/{topic}/json?poll=1&since=all`. The response is JSON lines; only events with `event = "message"` and the fields `id`, `time`, `message` are used.
- The ntfy.sh message limit is 4096 bytes (anything larger becomes an attachment), so the bundle is split into chunks.

### Messages

The ciphertext is encoded as unpadded base64url and cut into chunks of 3000 characters. The body of every message:

```
qt1:<transfer>:<index>/<total>:<chunk>
```

`transfer` is 8 random hex characters shared by all chunks of one send; `index` starts at 1. The receiver groups messages by `transfer`, keeps the complete groups and picks the one with the latest `time`. At most 400 chunks are allowed; anything beyond that is rejected.

## Security and limits

- Phrase strength: 2^88 possibilities. That is higher than most passwords, and offline brute force is pointless. Short codes (like magic-wormhole) need a PAKE, which v1 does not have.
- Data lives on the server for as long as it keeps its cache (hours on ntfy.sh). While anyone else knows the phrase, they can read the bundle. So: every send creates a **new** phrase; do not pass it over open channels and do not reuse it.
- The sender cannot delete messages from a public server; they disappear when the cache expires.
- ntfy.sh limits: under frequent requests the server answers 429. The client shows a clear error.
- To verify clients on other platforms, use the test vector above and the tests in `test/sync.test.js`.
