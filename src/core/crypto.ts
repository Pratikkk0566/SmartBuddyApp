import CryptoJS from "crypto-js";

function getRandomBytes(length: number): Uint8Array {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Crypto = require("expo-crypto");
    if (Crypto && typeof Crypto.getRandomBytes === "function") {
      return Crypto.getRandomBytes(length);
    }
  } catch {
    // Fallback when ExpoCrypto native module is not linked or unavailable
  }

  try {
    if (
      typeof globalThis !== "undefined" &&
      globalThis.crypto &&
      typeof globalThis.crypto.getRandomValues === "function"
    ) {
      const bytes = new Uint8Array(length);
      globalThis.crypto.getRandomValues(bytes);
      return bytes;
    }
  } catch {}

  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

// Matches Flutter's AES-256-CBC, PKCS7, EVP_BytesToKey/MD5 and OpenSSL Salted__ envelope.
export function encryptCredential(plainText: string): string {
  const salt = CryptoJS.enc.Hex.parse(
    Array.from(getRandomBytes(8), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join(""),
  );
  return CryptoJS.AES.encrypt(plainText, "sclyte_security", {
    salt,
  }).toString();
}
