import CryptoJS from 'crypto-js';

// Estrutura do pacote de recuperação guardado no Google Drive do utilizador
export interface RecoveryPackage {
  version: number;
  createdAt: number;
  encryptedSecret: string; // Segredo do 2FA encriptado com a password do utilizador
  salt: string;
}

/**
 * Encripta o segredo do 2FA localmente usando a password escolhida pelo utilizador
 */
export function encryptVault(totpSecret: string, password: string): string {
  const salt = CryptoJS.lib.WordArray.random(128 / 8).toString();
  const key = CryptoJS.PBKDF2(password, salt, { keySize: 256 / 32, iterations: 1000 });
  const encrypted = CryptoJS.AES.encrypt(totpSecret, key.toString()).toString();

  const pkg: RecoveryPackage = {
    version: 1,
    createdAt: Date.now(),
    encryptedSecret: encrypted,
    salt: salt,
  };

  return JSON.stringify(pkg, null, 2);
}

/**
 * Desencripta o pacote localmente no browser usando a password fornecida pelo utilizador
 */
export function decryptVault(packageJsonString: string, password: string): string {
  try {
    const pkg: RecoveryPackage = JSON.parse(packageJsonString);
    const key = CryptoJS.PBKDF2(password, pkg.salt, { keySize: 256 / 32, iterations: 1000 });
    const bytes = CryptoJS.AES.decrypt(pkg.encryptedSecret, key.toString());
    const originalText = bytes.toString(CryptoJS.enc.Utf8);

    if (!originalText) {
      throw new Error('Password incorreta ou ficheiro corrompido.');
    }
    return originalText; // Retorna o segredo original do 2FA
  } catch {
    throw new Error('Falha ao desencriptar o cofre local. Verifique a password.');
  }
}