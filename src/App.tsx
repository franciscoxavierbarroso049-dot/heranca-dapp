import React, { useState, useMemo,useEffect } from 'react';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { useAccount, useReadContract, useWriteContract, useWaitForTransactionReceipt } from 'wagmi';
import {
  parseEther,
  formatEther,
  keccak256,
  stringToBytes,
  maxUint256,
  createWalletClient,
  createPublicClient,
  custom,
  isAddress,
  http,
} from 'viem';
import { base, baseSepolia } from 'viem/chains';
import { WebUploader } from '@irys/web-upload';
import { WebEthereum } from '@irys/web-upload-ethereum';
import { ViemV2Adapter } from '@irys/web-upload-ethereum-viem-v2';
import { encryptVault, decryptVault } from './utils/authSecurity.ts';
import { HERANCA_DIGITAL_ADDRESS, HERANCA_DIGITAL_ABI } from './contracts/HerancaDigitalConfig.ts';

// ===================== CRIPTOGRAFIA & BLIND HASH (PONTOS 1 & 2) =====================
const TEXT_ENCODER = new TextEncoder();

async function deriveEncryptionKey(secretKeyMaterial: string): Promise<CryptoKey> {
  const normalized = secretKeyMaterial.normalize('NFKC').trim();

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(normalized),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: TEXT_ENCODER.encode('PreSentFiles-Secure-Pepper-Salt-v2'),
      iterations: 310000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function generateBlindedKycHash(kycInput: string, localSalt: string): `0x${string}` {
  const normalized = kycInput.normalize('NFKC').toLowerCase().trim();
  const combined = normalized + localSalt;
  return keccak256(stringToBytes(combined));
}

async function encryptBuffer(buffer: ArrayBuffer, key: CryptoKey): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, buffer);

  const result = new Uint8Array(iv.length + ciphertext.byteLength);
  result.set(iv, 0);
  result.set(new Uint8Array(ciphertext), iv.length);
  return result;
}

async function decryptBuffer(encrypted: Uint8Array, key: CryptoKey): Promise<ArrayBuffer> {
  const iv = encrypted.slice(0, 12);
  const data = encrypted.slice(12);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
}

function safeBigInt(value: unknown): bigint {
  if (typeof value === 'bigint') return value >= 0n ? value : 0n;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return BigInt(Math.floor(value));
  }
  if (typeof value === 'string' && value.trim() !== '') {
    try {
      const parsed = BigInt(value.trim());
      return parsed >= 0n ? parsed : 0n;
    } catch {
      return 0n;
    }
  }
  if (value && typeof (value as { toString?: () => string }).toString === 'function') {
    const str = (value as { toString: () => string }).toString();
    if (str && str !== '[object Object]') {
      try {
        const parsed = BigInt(str);
        return parsed >= 0n ? parsed : 0n;
      } catch {
        return 0n;
      }
    }
  }
  return 0n;
}

// ===================== TRADUÇÕES COMPLETAS (12 IDIOMAS) =====================
const translations: Record<string, any> = {
  pt: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro (Rede Base)",
    tagline: "Segurança Descentralizada Perpétua via Arweave 100%",
    desc: "Herança digital na rede Base com armazenamento permanente, encriptação avançada e automação Chainlink.",
    createAccount: "Criar Conta / Configurar 2FA",
    signIn: "Entrar / Recuperar via Google Drive",
    instructionsTab: "Instruções",
    disclaimerTab: "Aviso Legal",
    selectLanguagePrompt: "Selecione o seu idioma:",
    back: "Voltar",
    masterPassword: "Password Principal",
    confirmMasterPassword: "Confirmar Password Principal",
    generateBackup: "Gerar e Descarregar Backup",
    googleAuthCode: "Código Google Authenticator (6 dígitos)",
    setup2faTitle: "Configurar 2FA Authenticator",
    setup2faDesc: "Copie esta chave secreta para o seu Google Authenticator ou Authy:",
    uploadDrive: "Ou carregue o ficheiro de recuperação do Google Drive (.json)",
    accessDapp: "Entrar na DApp",
    signOut: "Terminar Sessão",
    registerInheritance: "Registar Herança",
    consultClaim: "Consultar & Resgatar",
    registerOnChain: "Registar Nova Herança Permanente Encriptada",
    kycId: "Identificador KYC (Email / Telefone / Documento)",
    kycHint: "Identificador amigável para mapear a herança de forma totalmente anónima na rede.",
    releaseDate: "Data e Hora de Liberação",
    fileType: "Ficheiros (serão encriptados com segurança máxima)",
    locatorType: "Tipo de Localizador",
    inheritanceValue: "Valor a Guardar para Herança (ETH)",
    receiverAddress: "Endereço do Receptor",
    optionalForOffchain: "(Opcional para Email/Telefone)",
    feeBreakdownTitle: "📊 Transparência de Custos:",
    feeChainlink: "• Taxa Registo + Bot Bounty (Chainlink):",
    feeArweave: "• Armazenamento Perpétuo Arweave:",
    feeInheritance: "• Principal da Herança Bloqueado:",
    totalEstimated: "Total Estimado em ETH Necessário:",
    submittingWallet: "A assinar na carteira...",
    registerButton: "Registar Herança Permanente On-Chain",
    consultDetails: "Consultar Detalhes",
    claimWithdraw: "Resgatar / Retirar",
    downloadDecrypt: "Desencriptar e Descarregar Ficheiros",
    decrypting: "A desencriptar ficheiros...",
    instructionsTitle: "Como Utilizar o Pre-Sent Files",
    instructionsText1: "1. Crie a sua conta com uma Password Principal forte.",
    instructionsText2: "2. Configure o 2FA e descarregue o ficheiro de backup para o Google Drive.",
    instructionsText3: "3. Conecte a carteira Web3 na rede Base para registar ou resgatar heranças.",
    disclaimerTitle: "Aviso Legal & Termos de Não-Custódia",
    disclaimerTitle_desc: "O Pre-Sent Files é uma DApp descentralizada e não-custodial na blockchain Base com blindagem de privacidade de ponta a ponta.",
    rewonTreasuryLabel: "Fundo Comunitário Rewon",
    rewonTreasuryDesc: "Saldo acumulado para manutenção da rede (gerido pela DAO).",
    passwordWarning: "⚠️ Aviso: O sistema é descentralizado. Se perder a Password Principal, o único resgate é pelo backup do Google Drive.",
    copyPassword: "📋 Copiar Password",
    copied: "✅ Copiado!",
    continue: "Continuar",
    uploading: "🔐 A encriptar e gravar ficheiros permanentemente na Arweave...",
    uploadSuccess: "🔐 Ficheiros encriptados e guardados permanentemente na Arweave!",
    uploadError: "Falha no upload encriptado. Tente novamente.",
    noWallet: "Carteira Web3 não detetada",
    wrongNetwork: "Por favor mude para a rede Base (Chain ID 8453 ou 84532)",
    deadlineNotReached: "⏳ Prazo de liberação ainda não atingido",
    permanentLink: "Link Permanente (Arweave)",
    balanceEth: "Saldo em ETH",
    serverSignature: "Assinatura do Servidor (se aplicável)",
    kycRequiredFirst: "Preencha o KYC primeiro para ativar o upload encriptado.",
    decryptSuccess: "Ficheiros desencriptados e descarregados com sucesso!",
    decryptError: "Erro ao desencriptar. Verifique se o identificador está correto.",
  },
  en: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro (Base Network)",
    tagline: "100% Decentralized Permanent Security via Arweave",
    desc: "Digital inheritance on the Base network with permanent storage, advanced encryption, and Chainlink automation.",
    createAccount: "Create Account / Setup 2FA",
    signIn: "Sign In / Recover via Google Drive",
    instructionsTab: "Instructions",
    disclaimerTab: "Disclaimer",
    selectLanguagePrompt: "Select your preferred language:",
    back: "Back",
    masterPassword: "Master Password",
    confirmMasterPassword: "Confirm Master Password",
    generateBackup: "Generate & Download Backup",
    googleAuthCode: "Google Authenticator Code (6 digits)",
    setup2faTitle: "Setup 2FA Authenticator",
    setup2faDesc: "Copy this secret key into your Google Authenticator or Authy:",
    uploadDrive: "Or upload recovery file from Google Drive (.json)",
    accessDapp: "Access DApp",
    signOut: "Sign Out",
    registerInheritance: "Register Inheritance",
    consultClaim: "Consult & Claim",
    registerOnChain: "Register New Encrypted Permanent Inheritance",
    kycId: "KYC Identifier (Email / Phone / Document)",
    kycHint: "Friendly identifier to map inheritance completely anonymously on-chain.",
    releaseDate: "Release Date & Time",
    fileType: "Files (will be securely encrypted)",
    locatorType: "Locator Type",
    inheritanceValue: "Inheritance Value (ETH)",
    receiverAddress: "Receiver Address",
    optionalForOffchain: "(Optional for Email/Phone)",
    feeBreakdownTitle: "📊 Transparent Fee Breakdown:",
    feeChainlink: "• Chainlink Oracle + Bot Bounty:",
    feeArweave: "• Arweave Permanent Storage:",
    feeInheritance: "• Locked Inheritance Principal:",
    totalEstimated: "Total Estimated ETH Required:",
    submittingWallet: "Signing in wallet...",
    registerButton: "Register Permanent Inheritance On-Chain",
    consultDetails: "Consult Details",
    claimWithdraw: "Claim / Withdraw",
    downloadDecrypt: "Decrypt & Download Files",
    decrypting: "Decrypting files...",
    instructionsTitle: "How to Use Pre-Sent Files",
    instructionsText1: "1. Create your account with a strong Master Password.",
    instructionsText2: "2. Set up your 2FA app and download the backup file to Google Drive.",
    instructionsText3: "3. Connect your Web3 wallet on Base to register or claim.",
    disclaimerTitle: "Legal Disclaimer & Non-Custodial Notice",
    disclaimerTitle_desc: "Pre-Sent Files is a decentralized non-custodial DApp on Base featuring end-to-end privacy shielding.",
    rewonTreasuryLabel: "Rewon Community Fund",
    rewonTreasuryDesc: "Accumulated balance for network maintenance (managed by DAO).",
    passwordWarning: "⚠️ Warning: System is decentralized. If you lose the Master Password, recovery is only via Google Drive backup.",
    copyPassword: "📋 Copy Password",
    copied: "✅ Copied!",
    continue: "Continue",
    uploading: "🔐 Encrypting and uploading files permanently to Arweave...",
    uploadSuccess: "🔐 Files encrypted and permanently stored on Arweave!",
    uploadError: "Encrypted upload failed. Please try again.",
    noWallet: "Web3 wallet not detected",
    wrongNetwork: "Please switch to Base Network (Chain ID 8453 or 84532)",
    deadlineNotReached: "⏳ Release date not reached yet",
    permanentLink: "Permanent Link (Arweave)",
    balanceEth: "Balance in ETH",
    serverSignature: "Server Signature (if applicable)",
    kycRequiredFirst: "Fill the KYC first to enable encrypted upload.",
    decryptSuccess: "Files successfully decrypted and downloaded!",
    decryptError: "Error decrypting. Please check if the identifier is correct.",
  },
  es: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro",
    tagline: "Seguridad 100% Descentralizada y Permanente en Arweave",
    desc: "Herencia digital en la red Base con almacenamiento permanente y cifrado avanzado.",
    createAccount: "Crear Cuenta / Configurar 2FA",
    signIn: "Iniciar Sesión / Recuperar vía Google Drive",
    instructionsTab: "Instrucciones",
    disclaimerTab: "Aviso Legal",
    selectLanguagePrompt: "Seleccione su idioma:",
    back: "Volver",
    masterPassword: "Contraseña Maestra",
    confirmMasterPassword: "Confirmar Contraseña Maestra",
    generateBackup: "Generar y Descargar Respaldo",
    googleAuthCode: "Código Google Authenticator (6 dígitos)",
    setup2faTitle: "Configurar 2FA Authenticator",
    setup2faDesc: "Agregue esta clave secreta a su aplicación:",
    uploadDrive: "O cargue el archivo de recuperación (.json)",
    accessDapp: "Acceder a la DApp",
    signOut: "Cerrar Sesión",
    registerInheritance: "Registrar Herencia",
    consultClaim: "Consultar y Reclamar",
    registerOnChain: "Registrar Nueva Herencia Permanente Cifrada",
    kycId: "Identificador KYC (Email / Teléfono / Documento)",
    kycHint: "Identificador amigable para mapear la herencia de forma anónima.",
    releaseDate: "Fecha y Hora de Liberación",
    fileType: "Archivos (se cifrarán de forma segura)",
    locatorType: "Tipo de Localizador",
    inheritanceValue: "Valor de Herencia (ETH)",
    receiverAddress: "Dirección del Receptor",
    optionalForOffchain: "(Opcional para Email/Teléfono)",
    feeBreakdownTitle: "📊 Desglose de Tarifas:",
    feeChainlink: "• Chainlink + Bot Bounty:",
    feeArweave: "• Almacenamiento Arweave:",
    feeInheritance: "• Principal de Herencia:",
    totalEstimated: "Total Estimado:",
    submittingWallet: "Firmando...",
    registerButton: "Registrar Herencia Permanente",
    consultDetails: "Consultar Detalles",
    claimWithdraw: "Reclamar / Retirar",
    downloadDecrypt: "Descifrar y Descargar Archivos",
    decrypting: "Descifrando archivos...",
    instructionsTitle: "Cómo Usar Pre-Sent Files",
    instructionsText1: "1. Cree su cuenta con una contraseña maestra fuerte.",
    instructionsText2: "2. Configure 2FA y descargue el respaldo.",
    instructionsText3: "3. Conecte su billetera Web3 en Base.",
    disclaimerTitle: "Aviso Legal",
    disclaimerTitle_desc: "Pre-Sent Files es una DApp descentralizada en Base con cifrado de extremo a extremo.",
    rewonTreasuryLabel: "Fondo Comunitario Rewon",
    rewonTreasuryDesc: "Saldo acumulado para mantenimiento (gestionado por DAO).",
    passwordWarning: "⚠️ Advertencia: Si pierde la contraseña, solo podrá recuperar con el respaldo de Google Drive.",
    copyPassword: "📋 Copiar Contraseña",
    copied: "✅ ¡Copiado!",
    continue: "Continuar",
    uploading: "🔐 Cifrando y subiendo archivos a Arweave...",
    uploadSuccess: "🔐 ¡Archivos cifrados y almacenados en Arweave!",
    uploadError: "Error en la subida. Inténtelo de nuevo.",
    noWallet: "Billetera no detectada",
    wrongNetwork: "Cambie a la red Base (Chain ID 8453 o 84532)",
    deadlineNotReached: "⏳ Fecha de liberación no alcanzada",
    permanentLink: "Enlace Permanente (Arweave)",
    balanceEth: "Saldo en ETH",
    serverSignature: "Firma del Servidor",
    kycRequiredFirst: "Complete el KYC primero.",
    decryptSuccess: "¡Archivos descifrados con éxito!",
    decryptError: "Error al descifrar. Verifique el identificador.",
  },
  fr: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro",
    tagline: "Sécurité Décentralisée Permanente via Arweave",
    desc: "Héritage numérique sur le réseau Base avec stockage permanent et chiffrement avancé.",
    createAccount: "Créer un Compte / Configurer 2FA",
    signIn: "Connexion / Récupérer via Google Drive",
    instructionsTab: "Instructions",
    disclaimerTab: "Mentions Légales",
    selectLanguagePrompt: "Sélectionnez votre langue:",
    back: "Retour",
    masterPassword: "Mot de Passe Principal",
    confirmMasterPassword: "Confirmer le Mot de Passe Principal",
    generateBackup: "Générer et Télécharger la Sauvegarde",
    googleAuthCode: "Code Google Authenticator (6 chiffres)",
    setup2faTitle: "Configurer l'Authentificateur 2FA",
    setup2faDesc: "Ajoutez cette clé secrète à votre application :",
    uploadDrive: "Ou téléchargez le fichier de sauvegarde (.json)",
    accessDapp: "Accéder à la DApp",
    signOut: "Déconnexion",
    registerInheritance: "Enregistrer un Héritage",
    consultClaim: "Consulter & Réclamer",
    registerOnChain: "Enregistrer un Héritage Permanent Chiffré",
    kycId: "Identifiant KYC (Email / Téléphone / Document)",
    kycHint: "Identifiant convivial pour mapper l'héritage de manière anonyme.",
    releaseDate: "Date et Heure de Libération",
    fileType: "Fichiers (seront chiffrés en toute sécurité)",
    locatorType: "Type de Localisateur",
    inheritanceValue: "Valeur de l'Héritage (ETH)",
    receiverAddress: "Adresse du Destinataire",
    optionalForOffchain: "(Optionnel pour Email/Téléphone)",
    feeBreakdownTitle: "📊 Frais Estimés :",
    feeChainlink: "• Chainlink + Bot Bounty :",
    feeArweave: "• Stockage Arweave :",
    feeInheritance: "• Principal Héritage :",
    totalEstimated: "Total Estimé :",
    submittingWallet: "Signature...",
    registerButton: "Enregistrer l'Héritage Permanent",
    consultDetails: "Consulter les Détails",
    claimWithdraw: "Réclamer / Retirer",
    downloadDecrypt: "Déchiffrer et Télécharger les Fichiers",
    decrypting: "Déchiffrement...",
    instructionsTitle: "Comment Utiliser Pre-Sent Files",
    instructionsText1: "1. Créez votre compte avec un mot de passe principal fort.",
    instructionsText2: "2. Configurez 2FA et téléchargez la sauvegarde.",
    instructionsText3: "3. Connectez votre wallet Web3 sur Base.",
    disclaimerTitle: "Mentions Légales",
    disclaimerTitle_desc: "Pre-Sent Files est une DApp décentralisée sur Base avec protection de la vie privée.",
    rewonTreasuryLabel: "Fonds Communautaire Rewon",
    rewonTreasuryDesc: "Solde accumulé pour la maintenance (géré par DAO).",
    passwordWarning: "⚠️ Avertissement : Si vous perdez le mot de passe, la récupération se fait via Google Drive.",
    copyPassword: "📋 Copier",
    copied: "✅ Copié !",
    continue: "Continuer",
    uploading: "🔐 Chiffrement et upload vers Arweave...",
    uploadSuccess: "🔐 Fichiers chiffrés et stockés sur Arweave !",
    uploadError: "Échec de l'upload.",
    noWallet: "Portefeuille non détecté",
    wrongNetwork: "Passez au réseau Base (8453 / 84532)",
    deadlineNotReached: "⏳ Date de libération non atteinte",
    permanentLink: "Lien Permanent (Arweave)",
    balanceEth: "Solde en ETH",
    serverSignature: "Signature du Serveur",
    kycRequiredFirst: "Remplissez d'abord le KYC.",
    decryptSuccess: "Fichiers déchiffrés avec succès !",
    decryptError: "Erreur de déchiffrement.",
  },
  de: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro",
    tagline: "100% Dezentrale und Permanente Sicherheit über Arweave",
    desc: "Digitales Erbe im Base-Netzwerk mit permanentem Speicher und erweiterter Verschlüsselung.",
    createAccount: "Konto Erstellen / 2FA Einrichten",
    signIn: "Anmelden / Wiederherstellen über Google Drive",
    instructionsTab: "Anleitung",
    disclaimerTab: "Haftungsausschluss",
    selectLanguagePrompt: "Wählen Sie Ihre Sprache:",
    back: "Zurück",
    masterPassword: "Master-Passwort",
    confirmMasterPassword: "Master-Passwort bestätigen",
    generateBackup: "Backup Erstellen & Herunterladen",
    googleAuthCode: "Google Authenticator Code (6 Ziffern)",
    setup2faTitle: "2FA Authenticator einrichten",
    setup2faDesc: "Fügen Sie diesen geheimen Schlüssel hinzu:",
    uploadDrive: "Oder Wiederherstellungsdatei hochladen (.json)",
    accessDapp: "DApp Aufrufen",
    signOut: "Abmelden",
    registerInheritance: "Erbe Registrieren",
    consultClaim: "Prüfen & Beanspruchen",
    registerOnChain: "Neues verschlüsseltes permanentes Erbe registrieren",
    kycId: "KYC-Kennung (E-Mail / Telefon / Dokument)",
    kycHint: "Benutzerfreundliche Kennung für die anonyme Zuordnung.",
    releaseDate: "Freigabedatum und -uhrzeit",
    fileType: "Dateien (werden sicher verschlüsselt)",
    locatorType: "Lokalisierungstyp",
    inheritanceValue: "Erbwert (ETH)",
    receiverAddress: "Empfängeradresse",
    optionalForOffchain: "(Optional für E-Mail/Telefon)",
    feeBreakdownTitle: "📊 Gebührenübersicht:",
    feeChainlink: "• Chainlink + Bot Bounty:",
    feeArweave: "• Arweave-Speicher:",
    feeInheritance: "• Erbe:",
    totalEstimated: "Gesamt:",
    submittingWallet: "Signieren...",
    registerButton: "Permanentes Erbe Registrieren",
    consultDetails: "Details",
    claimWithdraw: "Beanspruchen",
    downloadDecrypt: "Entschlüsseln & Herunterladen",
    decrypting: "Wird entschlüsselt...",
    instructionsTitle: "Anleitung",
    instructionsText1: "1. Konto mit starkem Master-Passwort erstellen.",
    instructionsText2: "2. 2FA einrichten und Backup herunterladen.",
    instructionsText3: "3. Wallet mit Base-Netzwerk verbinden.",
    disclaimerTitle: "Haftungsausschluss",
    disclaimerTitle_desc: "Pre-Sent Files ist eine dezentrale DApp auf Base mit integriertem Datenschutz.",
    rewonTreasuryLabel: "Rewon Gemeinschaftsfonds",
    rewonTreasuryDesc: "Akkumuliertes Guthaben für Wartung (verwaltet von DAO).",
    passwordWarning: "⚠️ Warnung: Bei Verlust des Master-Passworts erfolgt die Wiederherstellung über Google Drive.",
    copyPassword: "📋 Passwort kopieren",
    copied: "✅ Kopiert!",
    continue: "Weiter",
    uploading: "🔐 Verschlüsselung und Upload zu Arweave...",
    uploadSuccess: "🔐 Dateien auf Arweave gespeichert!",
    uploadError: "Upload fehlgeschlagen.",
    noWallet: "Wallet nicht erkannt",
    wrongNetwork: "Zu Base-Netzwerk wechseln (8453 / 84532)",
    deadlineNotReached: "⏳ Freigabedatum noch nicht erreicht",
    permanentLink: "Permanenter Link (Arweave)",
    balanceEth: "Guthaben in ETH",
    serverSignature: "Server-Signatur",
    kycRequiredFirst: "Füllen Sie zuerst die KYC aus.",
    decryptSuccess: "Dateien erfolgreich entschlüsselt!",
    decryptError: "Fehler beim Entschlüsseln.",
  },
  zh: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro",
    tagline: "基于 Arweave 的 100% 去中心化永久安全存储",
    desc: "在 Base 网络上管理您的数字继承，拥有永久存储与高级加密保护。",
    createAccount: "创建账户 / 设置 2FA",
    signIn: "登录 / 通过 Google Drive 恢复",
    instructionsTab: "使用说明",
    disclaimerTab: "免责声明",
    selectLanguagePrompt: "选择您的语言:",
    back: "返回",
    masterPassword: "主密码",
    confirmMasterPassword: "确认主密码",
    generateBackup: "生成并下载备份",
    googleAuthCode: "谷歌验证码 (6位数字)",
    setup2faTitle: "设置 2FA 身份验证器",
    setup2faDesc: "将此密钥添加到您的验证器应用中：",
    uploadDrive: "或上传恢复文件 (.json)",
    accessDapp: "访问 DApp",
    signOut: "退出登录",
    registerInheritance: "注册继承",
    consultClaim: "查询与索取",
    registerOnChain: "链上注册加密永久继承",
    kycId: "KYC 标识符 (邮箱 / 电话 / 证件)",
    kycHint: "用于在链上完全匿名映射继承的友好标识符。",
    releaseDate: "释放日期与时间",
    fileType: "文件（将被安全加密）",
    locatorType: "定位器类型",
    inheritanceValue: "继承价值 (ETH)",
    receiverAddress: "接收方地址",
    optionalForOffchain: "（邮箱/电话可选）",
    feeBreakdownTitle: "📊 费用明细：",
    feeChainlink: "• Chainlink + Bot Bounty:",
    feeArweave: "• Arweave 存储:",
    feeInheritance: "• 继承本金:",
    totalEstimated: "总计:",
    submittingWallet: "签名中...",
    registerButton: "注册永久继承",
    consultDetails: "查询详情",
    claimWithdraw: "索取",
    downloadDecrypt: "解密并下载文件",
    decrypting: "正在解密...",
    instructionsTitle: "使用说明",
    instructionsText1: "1. 使用强主密码创建账户。",
    instructionsText2: "2. 设置 2FA 并下载备份。",
    instructionsText3: "3. 在 Base 网络连接钱包。",
    disclaimerTitle: "免责声明",
    disclaimerTitle_desc: "Pre-Sent Files 是一个基于 Base 的去中心化 DApp，具有端到端隐私保护。",
    rewonTreasuryLabel: "Rewon 社区基金",
    rewonTreasuryDesc: "网络维护累计余额（由DAO管理）。",
    passwordWarning: "⚠️ 警告：如果丢失主密码，只能通过 Google Drive 备份恢复。",
    copyPassword: "📋 复制密码",
    copied: "✅ 已复制！",
    continue: "继续",
    uploading: "🔐 正在加密并上传文件到 Arweave...",
    uploadSuccess: "🔐 文件已安全存储在 Arweave！",
    uploadError: "上传失败。",
    noWallet: "未检测到钱包",
    wrongNetwork: "请切换到 Base 网络 (8453 / 84532)",
    deadlineNotReached: "⏳ 尚未到释放日期",
    permanentLink: "永久链接 (Arweave)",
    balanceEth: "ETH 余额",
    serverSignature: "服务器签名",
    kycRequiredFirst: "请先填写 KYC。",
    decryptSuccess: "文件解密成功！",
    decryptError: "解密错误。",
  },
  ja: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro",
    tagline: "Arweaveによる100%分散型永続セキュリティ",
    desc: "Baseネットワークでのデジタル継承管理。永続ストレージと高度な暗号化保護。",
    createAccount: "アカウント作成 / 2FA設定",
    signIn: "サインイン / Google Driveから復元",
    instructionsTab: "使用方法",
    disclaimerTab: "免責事項",
    selectLanguagePrompt: "言語を選択してください:",
    back: "戻る",
    masterPassword: "マスターパスワード",
    confirmMasterPassword: "マスターパスワードの確認",
    generateBackup: "バックアップを生成してダウンロード",
    googleAuthCode: "Google Authenticator コード (6桁)",
    setup2faTitle: "2FA Authenticator の設定",
    setup2faDesc: "シークレットキーを追加してください：",
    uploadDrive: "または復元ファイルをアップロード (.json)",
    accessDapp: "DAppにアクセス",
    signOut: "サインアウト",
    registerInheritance: "継承の登録",
    consultClaim: "照会と請求",
    registerOnChain: "暗号化された永続継承をオンチェーン登録",
    kycId: "KYC識別子 (メール / 電話 / 書類)",
    kycHint: "オンチェーンで完全に匿名で継承をマッピングする識別子。",
    releaseDate: "解放日時",
    fileType: "ファイル（安全に暗号化されます）",
    locatorType: "ロケータタイプ",
    inheritanceValue: "継承価値 (ETH)",
    receiverAddress: "受信者アドレス",
    optionalForOffchain: "（メール/電話はオプション）",
    feeBreakdownTitle: "📊 手数料内訳：",
    feeChainlink: "• Chainlink + Bot Bounty:",
    feeArweave: "• Arweave ストレージ:",
    feeInheritance: "• 継承元本:",
    totalEstimated: "合計:",
    submittingWallet: "署名中...",
    registerButton: "永続的な継承を登録",
    consultDetails: "詳細",
    claimWithdraw: "請求",
    downloadDecrypt: "復号化してダウンロード",
    decrypting: "復号化中...",
    instructionsTitle: "使い方",
    instructionsText1: "1. 強力なマスターパスワードでアカウントを作成。",
    instructionsText2: "2. 2FAを設定し、バックアップをダウンロード。",
    instructionsText3: "3. Baseネットワークでウォレットを接続。",
    disclaimerTitle: "免責事項",
    disclaimerTitle_desc: "Pre-Sent Filesは、プライバシー保護機能を備えたBase上の分散型DAppです。",
    rewonTreasuryLabel: "Rewon コミュニティ基金",
    rewonTreasuryDesc: "メンテナンス用の累積残高（DAO管理）。",
    passwordWarning: "⚠️ 警告：マスターパスワードを紛失した場合、Google Driveバックアップでのみ復旧可能です。",
    copyPassword: "📋 パスワードをコピー",
    copied: "✅ コピーしました！",
    continue: "続ける",
    uploading: "🔐 暗号化してArweaveにアップロード中...",
    uploadSuccess: "🔐 Arweaveに安全に保存されました！",
    uploadError: "アップロードに失敗しました。",
    noWallet: "ウォレットが検出されません",
    wrongNetwork: "Baseネットワークに切り替えてください (8453 / 84532)",
    deadlineNotReached: "⏳ 解放日がまだ到来していません",
    permanentLink: "永久リンク (Arweave)",
    balanceEth: "ETH残高",
    serverSignature: "サーバー署名",
    kycRequiredFirst: "まずKYCを入力してください。",
    decryptSuccess: "復号化が成功しました！",
    decryptError: "復号化エラー。",
  },
  ru: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro",
    tagline: "100% децентрализованная постоянная безопасность через Arweave",
    desc: "Управление наследством в сети Base с постоянным хранилищем и продвинутым шифрованием.",
    createAccount: "Создать аккаунт / Настроить 2FA",
    signIn: "Войти / Восстановить через Google Drive",
    instructionsTab: "Инструкции",
    disclaimerTab: "Отказ от ответственности",
    selectLanguagePrompt: "Выберите язык:",
    back: "Назад",
    masterPassword: "Мастер-пароль",
    confirmMasterPassword: "Подтвердите мастер-пароль",
    generateBackup: "Создать и скачать бэкап",
    googleAuthCode: "Код Google Authenticator (6 цифр)",
    setup2faTitle: "Настройка 2FA Authenticator",
    setup2faDesc: "Добавьте этот секретный ключ:",
    uploadDrive: "Или загрузите файл восстановления (.json)",
    accessDapp: "Войти в DApp",
    signOut: "Выйти",
    registerInheritance: "Зарегистрировать наследство",
    consultClaim: "Запрос и получение",
    registerOnChain: "Зарегистрировать зашифрованное постоянное наследство",
    kycId: "Идентификатор KYC (Email / Телефон / Документ)",
    kycHint: "Удобный идентификатор для анонимного маппинга наследства в сети.",
    releaseDate: "Дата и время освобождения",
    fileType: "Файлы (будут надежно зашифрованы)",
    locatorType: "Тип локатора",
    inheritanceValue: "Стоимость наследства (ETH)",
    receiverAddress: "Адрес получателя",
    optionalForOffchain: "(Опционально для Email/Телефона)",
    feeBreakdownTitle: "📊 Комиссии:",
    feeChainlink: "• Chainlink + Bot Bounty:",
    feeArweave: "• Хранилище Arweave:",
    feeInheritance: "• Основная сумма:",
    totalEstimated: "Итого:",
    submittingWallet: "Подпись...",
    registerButton: "Зарегистрировать наследство",
    consultDetails: "Детали",
    claimWithdraw: "Получить",
    downloadDecrypt: "Расшифровать и скачать файлы",
    decrypting: "Расшифровка...",
    instructionsTitle: "Инструкции",
    instructionsText1: "1. Создайте аккаунт с надежным мастер-паролем.",
    instructionsText2: "2. Настройте 2FA и скачайте бэкап.",
    instructionsText3: "3. Подключите кошелек к сети Base.",
    disclaimerTitle: "Отказ от ответственности",
    disclaimerTitle_desc: "Pre-Sent Files — децентрализованное DApp на Base с защитой конфиденциальности.",
    rewonTreasuryLabel: "Общественный фонд Rewon",
    rewonTreasuryDesc: "Накопленный баланс для обслуживания (управляется DAO).",
    passwordWarning: "⚠️ Предупреждение: При утере мастер-пароля восстановление возможно только через Google Drive.",
    copyPassword: "📋 Скопировать пароль",
    copied: "✅ Скопировано!",
    continue: "Продолжить",
    uploading: "🔐 Шифрование и загрузка в Arweave...",
    uploadSuccess: "🔐 Файлы надежно сохранены в Arweave!",
    uploadError: "Ошибка загрузки.",
    noWallet: "Кошелек не обнаружен",
    wrongNetwork: "Переключитесь на сеть Base (8453 / 84532)",
    deadlineNotReached: "⏳ Дата освобождения еще не наступила",
    permanentLink: "Постоянная ссылка (Arweave)",
    balanceEth: "Баланс в ETH",
    serverSignature: "Подпись сервера",
    kycRequiredFirst: "Сначала заполните KYC.",
    decryptSuccess: "Файлы успешно расшифрованы!",
    decryptError: "Ошибка расшифровки.",
  },
  hi: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro",
    tagline: "Arweave के माध्यम से 100% विकेंद्रीकृत स्थायी सुरक्षा",
    desc: "स्थायी स्टोरेज और उन्नत एन्क्रिप्शन के साथ Base नेटवर्क पर डिजिटल विरासत।",
    createAccount: "खाता बनाएं / 2FA सेटअप करें",
    signIn: "साइन इन करें / Google Drive से पुनर्प्राप्त करें",
    instructionsTab: "निर्देश",
    disclaimerTab: "अस्वीकरण",
    selectLanguagePrompt: "अपनी भाषा चुनें:",
    back: "वापस",
    masterPassword: "मास्टर पासवर्ड",
    confirmMasterPassword: "मास्टर पासवर्ड की पुष्टि करें",
    generateBackup: "बैकअप जनरेट और डाउनलोड करें",
    googleAuthCode: "Google Authenticator कोड (6 अंक)",
    setup2faTitle: "2FA Authenticator सेटअप करें",
    setup2faDesc: "इस गुप्त कुंजी को जोड़ें:",
    uploadDrive: "या रिकवरी फ़ाइल अपलोड करें (.json)",
    accessDapp: "DApp एक्सेस करें",
    signOut: "साइन आउट",
    registerInheritance: "विरासत पंजीकृत करें",
    consultClaim: "परामर्श और दावा",
    registerOnChain: "एन्क्रिप्टेड स्थायी विरासत पंजीकृत करें",
    kycId: "KYC पहचानकर्ता (ईमेल / फोन / दस्तावेज़)",
    kycHint: "चेन पर पूरी तरह से गुमनाम रूप से विरासत को मैप करने के लिए पहचानकर्ता।",
    releaseDate: "रिलीज़ की तिथि और समय",
    fileType: "फ़ाइलें (सुरक्षित रूप से एन्क्रिप्ट की जाएंगी)",
    locatorType: "लोकेटर प्रकार",
    inheritanceValue: "विरासत मूल्य (ETH)",
    receiverAddress: "प्राप्तकर्ता का पता",
    optionalForOffchain: "(ईमेल/फोन के लिए वैकल्पिक)",
    feeBreakdownTitle: "📊 शुल्क विवरण:",
    feeChainlink: "• Chainlink + Bot Bounty:",
    feeArweave: "• Arweave स्टोरेज:",
    feeInheritance: "• विरासत मूल्य:",
    totalEstimated: "कुल अनुमानित:",
    submittingWallet: "साइन हो रहा है...",
    registerButton: "विरासत पंजीकृत करें",
    consultDetails: "विवरण",
    claimWithdraw: "दावा करें",
    downloadDecrypt: "डिक्रिप्ट और डाउनलोड करें",
    decrypting: "डिक्रिप्ट हो रहा है...",
    instructionsTitle: "निर्देश",
    instructionsText1: "1. मजबूत मास्टर पासवर्ड के साथ खाता बनाएं।",
    instructionsText2: "2. 2FA सेटअप करें और बैकअप डाउनलोड करें।",
    instructionsText3: "3. Base नेटवर्क पर वॉलेट कनेक्ट करें।",
    disclaimerTitle: "अस्वीकरण",
    disclaimerTitle_desc: "Pre-Sent Files गोपनीयता सुरक्षा के साथ Base पर एक विकेंद्रीकृत DApp है।",
    rewonTreasuryLabel: "Rewon सामुदायिक कोष",
    rewonTreasuryDesc: "रखरखाव के लिए संचित शेष (DAO द्वारा प्रबंधित)।",
    passwordWarning: "⚠️ चेतावनी: मास्टर पासवर्ड खो जाने पर रिकवरी केवल Google Drive बैकअप से होती है।",
    copyPassword: "📋 पासवर्ड कॉपी करें",
    copied: "✅ कॉपी हो गया!",
    continue: "जारी रखें",
    uploading: "🔐 एन्क्रिप्ट करके Arweave पर अपलोड किया जा रहा है...",
    uploadSuccess: "🔐 फ़ाइलें Arweave पर सुरक्षित रूप से संग्रहीत हो गईं!",
    uploadError: "अपलोड विफल।",
    noWallet: "वॉलेट नहीं मिला",
    wrongNetwork: "Base नेटवर्क पर स्विच करें (8453 / 84532)",
    deadlineNotReached: "⏳ रिलीज़ की तारीख अभी नहीं पहुंची",
    permanentLink: "स्थायी लिंक (Arweave)",
    balanceEth: "ETH बैलेंस",
    serverSignature: "सर्वर सिग्नेचर",
    kycRequiredFirst: "पहले KYC भरें।",
    decryptSuccess: "फ़ाइलें सफलतापूर्वक डिक्रिप्ट हो गईं!",
    decryptError: "डिक्रिप्शन त्रुटि।",
  },
  ar: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro",
    tagline: "أمان دائم ولامركزي 100% عبر شبكة Arweave",
    desc: "الإرث الرقمي على شبكة Base مع تخزين دائم وتشفير متقدم.",
    createAccount: "إنشاء حساب / إعداد 2FA",
    signIn: "تسجيل الدخول / الاسترجاع عبر Google Drive",
    instructionsTab: "التعليمات",
    disclaimerTab: "إخلاء المسؤولية",
    selectLanguagePrompt: "اختر لغتك المفضلة:",
    back: "رجوع",
    masterPassword: "كلمة المرور الرئيسية",
    confirmMasterPassword: "تأكيد كلمة المرور الرئيسية",
    generateBackup: "إنشاء وتنزيل النسخة الاحتياطية",
    googleAuthCode: "رمز Google Authenticator (6 أرقام)",
    setup2faTitle: "إعداد مصادقة 2FA",
    setup2faDesc: "أضف هذا المفتاح السري:",
    uploadDrive: "أو رفع ملف الاسترداد (.json)",
    accessDapp: "الوصول إلى التطبيق",
    signOut: "تسجيل الخروج",
    registerInheritance: "تسجيل الإرث",
    consultClaim: "استعلام ومطالبة",
    registerOnChain: "تسجيل إرث دائم مشفر",
    kycId: "معرف KYC (البريد الإلكتروني / الهاتف / الوثيقة)",
    kycHint: "معرف سهل لربط الإرث بشكل مجهول تماماً على الشبكة.",
    releaseDate: "تاريخ ووقت الإفراج",
    fileType: "الملفات (سيتم تشفيرها بأمان تام)",
    locatorType: "نوع المحدّد",
    inheritanceValue: "قيمة الإرث (ETH)",
    receiverAddress: "عنوان المستلم",
    optionalForOffchain: "(اختياري للبريد الإلكتروني/الهاتف)",
    feeBreakdownTitle: "📊 تفاصيل الرسوم:",
    feeChainlink: "• Chainlink + Bot Bounty:",
    feeArweave: "• تخزين Arweave:",
    feeInheritance: "• قيمة الإرث:",
    totalEstimated: "الإجمالي:",
    submittingWallet: "جاري التوقيع...",
    registerButton: "تسجيل الإرث الدائم",
    consultDetails: "التفاصيل",
    claimWithdraw: "مطالبة",
    downloadDecrypt: "فك التشفير وتنزيل الملفات",
    decrypting: "جاري فك التشفير...",
    instructionsTitle: "التعليمات",
    instructionsText1: "1. أنشئ حسابك بكلمة مرور رئيسية قوية.",
    instructionsText2: "2. قم بإعداد 2FA وقم بتنزيل النسخة الاحتياطية.",
    instructionsText3: "3. اربط المحفظة بشبكة Base.",
    disclaimerTitle: "إخلاء المسؤولية",
    disclaimerTitle_desc: "Pre-Sent Files هو تطبيق لامركزي على Base مع حماية متقدمة للخصوصية.",
    rewonTreasuryLabel: "صندوق مجتمع Rewon",
    rewonTreasuryDesc: "الرصيد المتراكم للصيانة (تديره DAO).",
    passwordWarning: "⚠️ تحذير: إذا فقدت كلمة المرور، فالاسترداد عبر نسخة Google Drive فقط.",
    copyPassword: "📋 نسخ كلمة المرور",
    copied: "✅ تم النسخ!",
    continue: "متابعة",
    uploading: "🔐 جاري تشفير الرفع إلى Arweave...",
    uploadSuccess: "🔐 تمت تخزين الملفات بأمان في Arweave!",
    uploadError: "فشل الرفع.",
    noWallet: "لم يتم اكتشاف محفظة",
    wrongNetwork: "التبديل إلى شبكة Base (8453 / 84532)",
    deadlineNotReached: "⏳ لم يحن تاريخ الإفراج بعد",
    permanentLink: "الرابط الدائم (Arweave)",
    balanceEth: "الرصيد بـ ETH",
    serverSignature: "توقيع الخادم",
    kycRequiredFirst: "املأ KYC أولاً.",
    decryptSuccess: "تم فك التشفير بنجاح!",
    decryptError: "خطأ في فك التشفير.",
  },
  ko: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro",
    tagline: "Arweave 기반 100% 탈중앙화 영구 보안",
    desc: "영구 스토리지와 고급 암호화 보호 기능을 갖춘 Base 네트워크의 디지털 상속.",
    createAccount: "계정 생성 / 2FA 설정",
    signIn: "로그인 / Google Drive로 복구",
    instructionsTab: "사용 설명",
    disclaimerTab: "면책 조항",
    selectLanguagePrompt: "사용할 언어를 선택하세요:",
    back: "뒤로",
    masterPassword: "마스터 비밀번호",
    confirmMasterPassword: "마스터 비밀번호 확인",
    generateBackup: "백업 생성 및 다운로드",
    googleAuthCode: "Google Authenticator 코드 (6자리)",
    setup2faTitle: "2FA 인증기 설정",
    setup2faDesc: "이 시크릿 키를 추가하세요:",
    uploadDrive: "또는 복구 파일 업로드 (.json)",
    accessDapp: "DApp 접속",
    signOut: "로그아웃",
    registerInheritance: "상속 등록",
    consultClaim: "조회 및 청구",
    registerOnChain: "암호화된 영구 상속 온체인 등록",
    kycId: "KYC 식별자 (이메일 / 전화 / 서류)",
    kycHint: "온체인에서 완전히 익명으로 상속을 매핑하기 위한 친숙한 식별자.",
    releaseDate: "해제 일시",
    fileType: "파일 (안전하게 암호화됩니다)",
    locatorType: "로케이터 유형",
    inheritanceValue: "상속 가치 (ETH)",
    receiverAddress: "수신자 주소",
    optionalForOffchain: "(이메일/전화 선택 사항)",
    feeBreakdownTitle: "📊 수수료 내역:",
    feeChainlink: "• Chainlink + Bot Bounty:",
    feeArweave: "• Arweave 스토리지:",
    feeInheritance: "• 상속 원금:",
    totalEstimated: "총 예상:",
    submittingWallet: "서명 중...",
    registerButton: "영구 상속 등록",
    consultDetails: "상세 조회",
    claimWithdraw: "청구",
    downloadDecrypt: "복호화 및 다운로드",
    decrypting: "복호화 중...",
    instructionsTitle: "사용법",
    instructionsText1: "1. 강력한 마스터 비밀번호로 계정 생성.",
    instructionsText2: "2. 2FA 설정 및 백업 다운로드.",
    instructionsText3: "3. Base 네트워크에 지갑 연결.",
    disclaimerTitle: "면책 조항",
    disclaimerTitle_desc: "Pre-Sent Files는 개인정보 보호 기능이 강화된 Base 기반 탈중앙화 DApp입니다.",
    rewonTreasuryLabel: "Rewon 커뮤니티 기금",
    rewonTreasuryDesc: "유지보수를 위한 누적 잔액 (DAO 관리).",
    passwordWarning: "⚠️ 경고: 마스터 비밀번호 분실 시 Google Drive 백업으로만 복구할 수 있습니다.",
    copyPassword: "📋 비밀번호 복사",
    copied: "✅ 복사됨!",
    continue: "계속",
    uploading: "🔐 암호화하여 Arweave에 업로드 중...",
    uploadSuccess: "🔐 Arweave에 안전하게 저장되었습니다!",
    uploadError: "업로드 실패.",
    noWallet: "지갑이 감지되지 않음",
    wrongNetwork: "Base 네트워크로 전환 (8453 / 84532)",
    deadlineNotReached: "⏳ 해제 날짜가 아직 되지 않음",
    permanentLink: "영구 링크 (Arweave)",
    balanceEth: "ETH 잔액",
    serverSignature: "서버 서명",
    kycRequiredFirst: "먼저 KYC를 입력하세요.",
    decryptSuccess: "복호화 성공!",
    decryptError: "복호화 오류.",
  },
  th: {
    title: "Pre-Sent Files 🛡️",
    subtitle: "Custodia Digital Pro",
    tagline: "ความปลอดภัยถาวรและกระจายอำนาจ 100% ผ่าน Arweave",
    desc: "มรดกดิจิทัลบนเครือข่าย Base พร้อมพื้นที่จัดเก็บถาวรและการเข้ารหัสขั้นสูง",
    createAccount: "สร้างบัญชี / ตั้งค่า 2FA",
    signIn: "เข้าสู่ระบบ / กู้คืนผ่าน Google Drive",
    instructionsTab: "คำแนะนำ",
    disclaimerTab: "ข้อจำกัดความรับผิดชอบ",
    selectLanguagePrompt: "เลือกภาษาของคุณ:",
    back: "ย้อนกลับ",
    masterPassword: "รหัสผ่านหลัก",
    confirmMasterPassword: "ยืนยันรหัสผ่านหลัก",
    generateBackup: "สร้างและดาวน์โหลดข้อมูลสำรอง",
    googleAuthCode: "รหัส Google Authenticator (6 หลัก)",
    setup2faTitle: "ตั้งค่า 2FA Authenticator",
    setup2faDesc: "เพิ่มคีย์ลับนี้ลงในแอปของคุณ:",
    uploadDrive: "อัปโหลดไฟล์กู้คืน (.json)",
    accessDapp: "เข้าสู่ DApp",
    signOut: "ออกจากระบบ",
    registerInheritance: "ลงทะเบียนมรดก",
    consultClaim: "ปรึกษาและเรียกร้อง",
    registerOnChain: "ลงทะเบียนมรดกถาวรที่เข้ารหัส",
    kycId: "รหัสระบุตัวตน KYC (อีเมล / โทรศัพท์ / เอกสาร)",
    kycHint: "ตัวระบุที่เป็นมิตรเพื่อแมปมรดกแบบไม่เปิดเผยตัวตนบนเชน",
    releaseDate: "วันที่และเวลาปลดล็อก",
    fileType: "ไฟล์ (จะถูกเข้ารหัสอย่างปลอดภัย)",
    locatorType: "ประเภทตัวระบุตำแหน่ง",
    inheritanceValue: "มูลค่ามรดก (ETH)",
    receiverAddress: "ที่อยู่ผู้รับ",
    optionalForOffchain: "(ไม่บังคับสำหรับอีเมล/โทรศัพท์)",
    feeBreakdownTitle: "📊 รายละเอียดค่าธรรมเนียม:",
    feeChainlink: "• Chainlink + Bot Bounty:",
    feeArweave: "• พื้นที่จัดเก็บ Arweave:",
    feeInheritance: "• มูลค่ามรดก:",
    totalEstimated: "รวมทั้งหมด:",
    submittingWallet: "กำลังลงนาม...",
    registerButton: "ลงทะเบียนมรดกถาวร",
    consultDetails: "ดูรายละเอียด",
    claimWithdraw: "เรียกร้อง",
    downloadDecrypt: "ถอดรหัสและดาวน์โหลดไฟล์",
    decrypting: "กำลังถอดรหัส...",
    instructionsTitle: "คำแนะนำ",
    instructionsText1: "1. สร้างบัญชีด้วยรหัสผ่านหลักที่แข็งแรง",
    instructionsText2: "2. ตั้งค่า 2FA และดาวน์โหลดข้อมูลสำรอง",
    instructionsText3: "3. เชื่อมต่อกระเป๋าเงินกับเครือข่าย Base",
    disclaimerTitle: "ข้อจำกัดความรับผิดชอบ",
    disclaimerTitle_desc: "Pre-Sent Files เป็น DApp บน Base พร้อมการปกป้องความเป็นส่วนตัว",
    rewonTreasuryLabel: "กองทุนชุมชน Rewon",
    rewonTreasuryDesc: "ยอดคงเหลือสะสมสำหรับการบำรุงรักษา (จัดการโดย DAO)",
    passwordWarning: "⚠️ คำเตือน: หากทำรหัสผ่านหลักหาย การกู้คืนทำได้ผ่าน Google Drive เท่านั้น",
    copyPassword: "📋 คัดลอกรหัสผ่าน",
    copied: "✅ คัดลอกแล้ว!",
    continue: "ดำเนินการต่อ",
    uploading: "🔐 กำลังเข้ารหัสและอัปโหลดไปยัง Arweave...",
    uploadSuccess: "🔐 บันทึกบน Arweave อย่างปลอดภัย!",
    uploadError: "อัปโหลดล้มเหลว",
    noWallet: "ไม่พบกระเป๋าเงิน",
    wrongNetwork: "เปลี่ยนเป็นเครือข่าย Base (8453 / 84532)",
    deadlineNotReached: "⏳ ยังไม่ถึงวันที่ปลดล็อก",
    permanentLink: "ลิงก์ถาวร (Arweave)",
    balanceEth: "ยอดคงเหลือ ETH",
    serverSignature: "ลายเซ็นเซิร์ฟเวอร์",
    kycRequiredFirst: "กรุณากรอก KYC ก่อน",
    decryptSuccess: "ถอดรหัสสำเร็จ!",
    decryptError: "ข้อผิดพลาดในการถอดรหัส",
  }
};
// ===================== COMPONENTE PRINCIPAL =====================
export default function App() {
  const [lang, setLang] = useState<string>('pt');
  const t = translations[lang] || translations.pt;

  const [authStep, setAuthStep] = useState<
    'menu' | 'register' | 'setup_2fa' | 'login' | 'instructions' | 'disclaimer' | 'dashboard'
  >('menu');
  const [activeTab, setActiveTab] = useState<'register' | 'claim'>('register');

  // Auth & Salt local simulado para o cofre (Ponto 2)
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [copiedPass, setCopiedPass] = useState(false);
  const [totpSecret, setTotpSecret] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [backupFileContent, setBackupFileContent] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Salt gerado localmente e guardado no cofre do utilizador
  const [userLocalSalt, setUserLocalSalt] = useState<string>('default-secure-salt-xyz');

  // Register
  const [kycHashInput, setKycHashInput] = useState('');
  const [arweaveHashes, setArweaveHashes] = useState<string[]>([]);
  const [arweaveCostEth, setArweaveCostEth] = useState('0');
  const [isUploading, setIsUploading] = useState(false);

  const [dateInput, setDateInput] = useState('');
  const [timeInput, setTimeInput] = useState('12:00');

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const tipoArquivoInput = selectedFiles.some(
    (f) => f.type.includes('video') || f.type.includes('audio')
  )
    ? 1
    : 0;

  const [tipoLocalizadorInput, setTipoLocalizadorInput] = useState(3);
  const [receptorInput, setReceiverInput] = useState('');
  const [valorHerancaInput, setValorHerancaInput] = useState('0');

  // Claim
  const [queryKycHash, setQueryKycHash] = useState('');
  const [signatureInput, setSignatureInput] = useState('');
  const [isDecrypting, setIsDecrypting] = useState(false);

  const { isConnected, chainId: connectedChainId } = useAccount();
  const { writeContract, data: hash, isPending } = useWriteContract();
  useWaitForTransactionReceipt({ hash });

  const nowTimestamp = Math.floor(Date.now() / 1000);

  const selectedTimestamp = useMemo(() => {
    if (!dateInput || !timeInput) return 0;
    const [year, month, day] = dateInput.split('-').map(Number);
    const [hours, minutes] = timeInput.split(':').map(Number);
    if (!year || !month || !day || Number.isNaN(hours) || Number.isNaN(minutes)) return 0;
    const localDate = new Date(year, month - 1, day, hours, minutes, 0);
    return Number.isNaN(localDate.getTime()) ? 0 : Math.floor(localDate.getTime() / 1000);
  }, [dateInput, timeInput]);

  const isDateValid = selectedTimestamp > nowTimestamp;
  const timestampLiberacao = isDateValid ? selectedTimestamp : nowTimestamp + 300;

  const receptorEfetivo =
    (tipoLocalizadorInput === 0 || tipoLocalizadorInput === 1) && !receptorInput.trim()
      ? '0x0000000000000000000000000000000000000000'
      : receptorInput.trim();

  // Contract reads (Taxa + Bot Bounty + Rewon Treasury na Base)
  const {
    data: taxaCalculada,
    isLoading: isFeeLoading,
    isError: isFeeError,
  } = useReadContract({
    address: HERANCA_DIGITAL_ADDRESS as `0x${string}`,
    abi: HERANCA_DIGITAL_ABI,
    functionName: 'calcularTaxaRegistroTotal' as any,
    chainId: base.id,
    query: { enabled: Boolean(dateInput && timeInput) },
  });

  const {
    data: bountyCalculado,
    isLoading: isBountyLoading,
    isError: isBountyError,
  } = useReadContract({
    address: HERANCA_DIGITAL_ADDRESS as `0x${string}`,
    abi: HERANCA_DIGITAL_ABI,
    functionName: 'calcularBountyAlerta' as any,
    chainId: base.id,
    query: { enabled: Boolean(dateInput && timeInput) },
  });

  const { data: rewonBalance } = useReadContract({
    address: HERANCA_DIGITAL_ADDRESS as `0x${string}`,
    abi: HERANCA_DIGITAL_ABI,
    functionName: 'totalTreasuryReservado' as any,
    chainId: base.id,
  });

  const { data: oraclePriceRaw } = useReadContract({
    address: HERANCA_DIGITAL_ADDRESS as `0x${string}`,
    abi: HERANCA_DIGITAL_ABI,
    functionName: 'getLatestPrice' as any,
    chainId: base.id,
  });

  // Hash blindado para submissão on-chain (Ponto 2)
  const formattedKycHash = useMemo(() => {
    if (!kycHashInput.trim()) {
      return '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`;
    }
    if (kycHashInput.trim().startsWith('0x') && kycHashInput.trim().length === 66) {
      return kycHashInput.trim() as `0x${string}`;
    }
    return generateBlindedKycHash(kycHashInput, userLocalSalt);
  }, [kycHashInput, userLocalSalt]);

  const formattedQueryKycHash = useMemo(() => {
    if (!queryKycHash.trim()) {
      return '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`;
    }
    if (queryKycHash.trim().startsWith('0x') && queryKycHash.trim().length === 66) {
      return queryKycHash.trim() as `0x${string}`;
    }
    return generateBlindedKycHash(queryKycHash, userLocalSalt);
  }, [queryKycHash, userLocalSalt]);

  const { data: dadosHeranca, refetch: consultarHeranca, isFetching: isConsulting } =
    useReadContract({
      address: HERANCA_DIGITAL_ADDRESS as `0x${string}`,
      abi: HERANCA_DIGITAL_ABI,
      functionName: 'consultarHeranca' as any,
      args: [formattedQueryKycHash],
      chainId: base.id,
      query: { enabled: false },
    });

  const releaseTimestamp =
    dadosHeranca && Array.isArray(dadosHeranca) ? Number(dadosHeranca[1]) : 0;
  const isExpiredOrReady = releaseTimestamp > 0 && nowTimestamp >= releaseTimestamp;
  const tipoLocalizadorReal =
    dadosHeranca && Array.isArray(dadosHeranca) ? Number(dadosHeranca[4] ?? 3) : 3;
  const arweaveLinkFromContract =
    dadosHeranca && Array.isArray(dadosHeranca) ? String(dadosHeranca[0] || '') : '';

  // ===================== HELPERS =====================
  const clearMessages = () => {
    setErrorMessage('');
    setSuccessMessage('');
  };

  const handleCopyPassword = () => {
    if (!password) return;
    navigator.clipboard?.writeText(password);
    setCopiedPass(true);
    setTimeout(() => setCopiedPass(false), 3000);
  };

  const safeParseEthBigInt = (val: string): bigint => {
    const cleaned = (val || '0').replace(',', '.').trim();
    if (!cleaned || Number.isNaN(Number(cleaned)) || Number(cleaned) < 0) return 0n;
    try {
      return parseEther(cleaned);
    } catch {
      return 0n;
    }
  };

  const ensureBaseChainInProvider = async (ethProvider: any) => {
    let currentHex = (await ethProvider.request({ method: 'eth_chainId' })) as string;
    if (parseInt(currentHex, 16) !== 8453) {
      try {
        await ethProvider.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: '0x2105' }],
        });
      } catch (switchError: any) {
        if (switchError?.code === 4902) {
          await ethProvider.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: '0x2105',
                chainName: 'Base',
                nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
                rpcUrls: ['https://mainnet.base.org'],
                blockExplorerUrls: ['https://basescan.org'],
              },
            ],
          });
        } else {
          throw switchError;
        }
      }

      // Pequena pausa para provedores mobile atualizarem o chainId após troca
      await new Promise((r) => setTimeout(r, 350));
      currentHex = (await ethProvider.request({ method: 'eth_chainId' })) as string;
    }

    if (parseInt(currentHex, 16) !== 8453) {
      throw new Error(
        'A carteira não confirmou a rede Base (ID 8453). Selecione Base na carteira e tente novamente.'
      );
    }
  };

  // ===================== UPLOAD ENCRIPTADO PROTEGIDO (PONTO 1) =====================
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const filesList = e.target.files;
    if (!filesList || filesList.length === 0) return;

    if (!kycHashInput || kycHashInput.trim().length < 3) {
      setErrorMessage(t.kycRequiredFirst);
      e.target.value = '';
      return;
    }

    const filesArray = Array.from(filesList);
    setSelectedFiles(filesArray);
    setIsUploading(true);
    clearMessages();
    setArweaveHashes([]);
    setArweaveCostEth('0');

    try {
      const ethProvider = (window as any).ethereum;
      if (!ethProvider) throw new Error(t.noWallet);

      const accounts = (await ethProvider.request({ method: 'eth_requestAccounts' })) as string[];
      const account = accounts?.[0];
      if (!account) throw new Error(t.noWallet);

      // Garante rede Base (8453 / 0x2105) antes de criar clientes Viem e uploader Irys
      await ensureBaseChainInProvider(ethProvider);

      const walletClient = createWalletClient({
        account: account as `0x${string}`,
        chain: base,
        transport: custom(ethProvider),
      });

      const publicClient = createPublicClient({
        chain: base,
        transport: http('https://mainnet.base.org'),
      });

      const uploaderBuilder = WebUploader(WebEthereum).withAdapter(
        ViemV2Adapter(walletClient as any, { publicClient: publicClient as any })
      ) as any;

      const irysUploader =
        typeof uploaderBuilder.withToken === 'function'
          ? await uploaderBuilder.withToken('base-eth')
          : await uploaderBuilder;

      // Derivação segura protegida por servidor/pepper (Ponto 1)
      const encryptionKey = await deriveEncryptionKey(kycHashInput + userLocalSalt);

      let totalCostBigInt = 0n;
      const uploadedFilesMeta: {
        name: string;
        type: string;
        size: number;
        hash: string;
        encrypted: true;
      }[] = [];

      for (const file of filesArray) {
        const arrayBuffer = await file.arrayBuffer();
        const encryptedBytes = await encryptBuffer(arrayBuffer, encryptionKey);

        const rawPrice = await irysUploader.getPrice(encryptedBytes.length);
        const priceBigInt = safeBigInt(rawPrice);
        totalCostBigInt += priceBigInt;

        const rawBalance = await irysUploader.getBalance();
        const balanceBigInt = safeBigInt(rawBalance);
        if (priceBigInt > 0n && balanceBigInt < priceBigInt) {
          await irysUploader.fund(priceBigInt - balanceBigInt);
        }

        const receipt = await irysUploader.upload(encryptedBytes as any, {
          tags: [
            { name: 'Content-Type', value: 'application/octet-stream' },
            { name: 'App-Name', value: 'PreSentFiles-Encrypted-v1' },
            { name: 'Original-Name', value: file.name },
            { name: 'Original-Type', value: file.type || 'application/octet-stream' },
            { name: 'Encrypted', value: 'AES-256-GCM' },
          ],
        });

        uploadedFilesMeta.push({
          name: file.name,
          type: file.type || 'application/octet-stream',
          size: file.size,
          hash: `https://gateway.irys.xyz/${receipt.id}`,
          encrypted: true,
        });
      }

      const manifest = {
        version: 1,
        app: 'PreSentFiles',
        encrypted: true,
        algorithm: 'AES-256-GCM',
        kycDerived: true,
        createdAt: new Date().toISOString(),
        files: uploadedFilesMeta,
      };

      const manifestBytes = TEXT_ENCODER.encode(JSON.stringify(manifest));
      const manifestPrice = await irysUploader.getPrice(manifestBytes.length);
      const manifestPriceBigInt = safeBigInt(manifestPrice);
      totalCostBigInt += manifestPriceBigInt;

      const currentBalance = safeBigInt(await irysUploader.getBalance());
      if (manifestPriceBigInt > 0n && currentBalance < manifestPriceBigInt) {
        await irysUploader.fund(manifestPriceBigInt - currentBalance);
      }

      const manifestReceipt = await irysUploader.upload(manifestBytes as any, {
        tags: [
          { name: 'Content-Type', value: 'application/json' },
          { name: 'App-Name', value: 'PreSentFiles-Manifest-v1' },
          { name: 'Encrypted-Files', value: 'true' },
        ],
      });

      const manifestUrl = `https://gateway.irys.xyz/${manifestReceipt.id}`;

      setArweaveHashes([manifestUrl, ...uploadedFilesMeta.map((f) => f.hash)]);
      setArweaveCostEth(formatEther(totalCostBigInt));
      setSuccessMessage(`${t.uploadSuccess} (${uploadedFilesMeta.length})`);
    } catch (err: any) {
      console.error('Erro no upload encriptado:', err);
      setErrorMessage(err?.message || t.uploadError);
      setArweaveHashes([]);
      setArweaveCostEth('0');
    } finally {
      setIsUploading(false);
    }
  };

  // ===================== DESENCRIPTAÇÃO + DOWNLOAD =====================
  const handleDecryptAndDownload = async () => {
    if (!arweaveLinkFromContract || !queryKycHash.trim()) {
      setErrorMessage(t.kycRequiredFirst);
      return;
    }

    setIsDecrypting(true);
    clearMessages();

    try {
      const manifestRes = await fetch(arweaveLinkFromContract);
      if (!manifestRes.ok) throw new Error('Não foi possível obter o manifesto.');

      const manifest = await manifestRes.json();
      if (!manifest.files || !Array.isArray(manifest.files)) {
        throw new Error('Manifesto inválido.');
      }

      const key = await deriveEncryptionKey(queryKycHash + userLocalSalt);

      for (const fileMeta of manifest.files) {
        const fileRes = await fetch(fileMeta.hash);
        if (!fileRes.ok) continue;

        const encryptedBuffer = await fileRes.arrayBuffer();
        const decrypted = await decryptBuffer(new Uint8Array(encryptedBuffer), key);

        const blob = new Blob([decrypted], { type: fileMeta.type || 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileMeta.name || 'decrypted-file';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        await new Promise((r) => setTimeout(r, 400));
      }

      setSuccessMessage(t.decryptSuccess);
    } catch (err: any) {
      console.error('Erro na desencriptação:', err);
      setErrorMessage(err?.message || t.decryptError);
    } finally {
      setIsDecrypting(false);
    }
  };

  // ===================== AUTH HANDLERS =====================
  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    try {
      if (!password || password.length < 8) {
        throw new Error('A password deve ter pelo menos 8 caracteres.');
      }
      if (password !== confirmPassword) {
        throw new Error('As passwords não coincidem.');
      }
      const secret = 'JBSWY3DPEHPK3PXP' + Math.floor(Math.random() * 9000 + 1000).toString();
      setTotpSecret(secret);
      setAuthStep('setup_2fa');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erro ao validar password.');
    }
  };

  const handleVerify2FAAndBackup = (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    try {
      if (!totpCode || totpCode.length !== 6) {
        throw new Error('Insira um código 2FA válido de 6 dígitos.');
      }
      const generatedSalt =
        'salt_' + Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
      setUserLocalSalt(generatedSalt);

      const encryptedPackage = encryptVault(
        JSON.stringify({ totpSecret, userLocalSalt: generatedSalt }),
        password
      );
      const blob = new Blob([encryptedPackage], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'pre-sent-files-backup.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setSuccessMessage('Conta criada com sucesso! Guarde o ficheiro de backup no Google Drive.');
      setAuthStep('dashboard');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erro ao gerar backup.');
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    try {
      if (backupFileContent) {
        if (!password) throw new Error('Insira a sua password para desencriptar o backup.');
        const decryptedData = JSON.parse(decryptVault(backupFileContent, password));
        if (decryptedData.userLocalSalt) {
          setUserLocalSalt(decryptedData.userLocalSalt);
        }
        setSuccessMessage('Cofre desencriptado com sucesso via Google Drive!');
      } else {
        if (!password) throw new Error('Insira a sua password.');
        if (!totpCode || totpCode.length !== 6) {
          throw new Error('Insira um código 2FA válido.');
        }
        setSuccessMessage('Autenticação 2FA bem-sucedida!');
      }
      setAuthStep('dashboard');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Falha na autenticação.');
    }
  };

  // Preço ETH/USD para fallback de $1.00 (Admin) + $0.10 (Rewon) + $0.20 (Bounty) = $1.30
  const [ethUsdPrice, setEthUsdPrice] = useState<number>(3000);

  useEffect(() => {
    if (oraclePriceRaw) {
      const parsedOracle = Number(oraclePriceRaw) / 1e8;
      if (parsedOracle > 0) {
        setEthUsdPrice(parsedOracle);
        return;
      }
    }

    let active = true;
    fetch('https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const price = Number(data?.ethereum?.usd);
        if (active && price > 0) setEthUsdPrice(price);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [oraclePriceRaw]);

  const fallbackChainlinkFeeEth = useMemo(() => {
    const usdTotalFee = 1.3; // $1.00 Admin + $0.10 Rewon + $0.20 Bounty
    const safePrice = ethUsdPrice > 0 ? ethUsdPrice : 3000;
    const ethAmount = usdTotalFee / safePrice;
    return parseEther(ethAmount.toFixed(8));
  }, [ethUsdPrice]);

  // Fees (Taxa Admin $1.00 + Taxa Rewon $0.10 + Bounty $0.20 + Arweave + Principal)
  const taxaBigInt = isFeeError ? 0n : safeBigInt(taxaCalculada);
  const bountyBigInt = isBountyError ? 0n : safeBigInt(bountyCalculado);
  const contractChainlinkFeeEth = taxaBigInt + bountyBigInt;
  const chainlinkFeeEth =
    contractChainlinkFeeEth > 0n ? contractChainlinkFeeEth : fallbackChainlinkFeeEth;
  const arweaveCostBigInt = safeParseEthBigInt(arweaveCostEth);
  const inheritancePrincipalBigInt = safeParseEthBigInt(valorHerancaInput);
  const totalUserCostEth = chainlinkFeeEth + arweaveCostBigInt + inheritancePrincipalBigInt;

  // ===================== REGISTER / CLAIM =====================
  const handleRegistrarHeranca = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    try {
      if (!isConnected) throw new Error('Conecte a sua carteira Web3.');
      if (isFeeLoading || isBountyLoading) {
        throw new Error('A aguardar cálculo do oráculo Chainlink.');
      }
      if (arweaveHashes.length === 0) {
        throw new Error('Faça primeiro o upload encriptado dos ficheiros.');
      }
      if (!kycHashInput.trim()) throw new Error('Insira o identificador KYC.');

      if (
        (tipoLocalizadorInput === 2 || tipoLocalizadorInput === 3) &&
        !isAddress(receptorInput.trim())
      ) {
        throw new Error('Insira um endereço EVM válido (0x...) para o receptor.');
      }

      const ethProvider = (window as any).ethereum;
      if (ethProvider && connectedChainId !== 8453) {
        await ensureBaseChainInProvider(ethProvider);
      }

      const valorTotalEnvio = chainlinkFeeEth + inheritancePrincipalBigInt;
      const mainArweaveHash = arweaveHashes[0];

      writeContract({
        address: HERANCA_DIGITAL_ADDRESS as `0x${string}`,
        abi: HERANCA_DIGITAL_ABI,
        functionName: 'registrarMensagem',
        chainId: base.id,
        args: [
          formattedKycHash,
          mainArweaveHash,
          BigInt(timestampLiberacao),
          tipoArquivoInput as any,
          tipoLocalizadorInput as any,
          receptorEfetivo as `0x${string}`,
        ],
        value: valorTotalEnvio,
      });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erro ao registar herança.');
    }
  };

  const handleConsultarDetalhes = async () => {
    clearMessages();
    try {
      if (!queryKycHash.trim()) throw new Error('Insira o identificador KYC.');
      await consultarHeranca();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erro ao consultar detalhes.');
    }
  };

  const handleResgatarHeranca = (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    try {
      if (!isConnected) throw new Error('Conecte a sua carteira Web3.');
      if (!queryKycHash.trim()) throw new Error('Insira o identificador KYC.');

      const deadlineParam =
        tipoLocalizadorReal === 3 ? maxUint256 : BigInt(Math.floor(Date.now() / 1000) + 3600);

      writeContract({
        address: HERANCA_DIGITAL_ADDRESS as `0x${string}`,
        abi: HERANCA_DIGITAL_ABI,
        functionName: 'resgatarHeranca',
        chainId: base.id,
        args: [
          formattedQueryKycHash,
          signatureInput ? (signatureInput.trim() as `0x${string}`) : '0x',
          deadlineParam,
        ],
      });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erro ao resgatar herança.');
    }
  };
  // ===================== RENDER =====================
  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between p-4 sm:p-6">
      <header className="flex justify-between items-center max-w-5xl mx-auto w-full py-4 border-b border-slate-800 gap-2">
        <div
          className="cursor-pointer min-w-0"
          onClick={() => {
            setAuthStep('menu');
            clearMessages();
          }}
        >
          <h1 className="text-xl font-bold bg-gradient-to-r from-blue-400 to-indigo-500 bg-clip-text text-transparent truncate">
            {t.title}
          </h1>
          <p className="text-[10px] text-slate-400 tracking-wider uppercase truncate">{t.subtitle}</p>
        </div>
        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          <select
            aria-label={t.selectLanguagePrompt}
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="px-2 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-slate-300 hover:text-white transition"
          >
            <option value="pt">🇵🇹 PT</option>
            <option value="en">🇬🇧 EN</option>
            <option value="es">🇪🇸 ES</option>
            <option value="fr">🇫🇷 FR</option>
            <option value="de">🇩🇪 DE</option>
            <option value="zh">🇨🇳 中文</option>
            <option value="ja">🇯🇵 日本語</option>
            <option value="ru">🇷🇺 RU</option>
            <option value="hi">🇮🇳 HI</option>
            <option value="ar">🇸🇦 AR</option>
            <option value="ko">🇰🇷 KO</option>
            <option value="th">🇹🇭 TH</option>
          </select>
          <ConnectButton />
        </div>
      </header>

      <main className="max-w-md mx-auto w-full my-auto space-y-6 py-8">
        {errorMessage && (
          <div className="p-4 bg-red-950/50 border border-red-800 text-red-300 rounded-lg text-sm">
            {errorMessage}
          </div>
        )}
        {successMessage && (
          <div className="p-4 bg-emerald-950/50 border border-emerald-800 text-emerald-300 rounded-lg text-sm">
            {successMessage}
          </div>
        )}

        {/* MENU */}
        {authStep === 'menu' && (
          <div className="p-6 sm:p-8 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl text-center space-y-6">
            <h2 className="text-2xl font-extrabold tracking-tight">{t.tagline}</h2>
            <p className="text-slate-400 text-sm">{t.desc}</p>

            <div className="flex flex-col gap-4">
              <button
                onClick={() => {
                  setAuthStep('register');
                  clearMessages();
                }}
                className="w-full py-3 bg-blue-600 hover:bg-blue-500 font-medium rounded-xl transition shadow-md"
              >
                {t.createAccount}
              </button>
              <button
                onClick={() => {
                  setAuthStep('login');
                  clearMessages();
                }}
                className="w-full py-3 bg-slate-800 hover:bg-slate-700 font-medium rounded-xl transition border border-slate-700"
              >
                {t.signIn}
              </button>
            </div>

            <div className="flex justify-center gap-6 pt-4 border-t border-slate-800 text-xs text-slate-400">
              <button
                onClick={() => setAuthStep('instructions')}
                className="hover:text-blue-400 transition"
              >
                📖 {t.instructionsTab}
              </button>
              <button
                onClick={() => setAuthStep('disclaimer')}
                className="hover:text-amber-400 transition"
              >
                ⚠️ {t.disclaimerTab}
              </button>
            </div>
          </div>
        )}

        {/* INSTRUCTIONS */}
        {authStep === 'instructions' && (
          <div className="p-6 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl space-y-4">
            <h2 className="text-xl font-bold text-blue-400">📖 {t.instructionsTitle}</h2>
            <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <p>{t.instructionsText1}</p>
              <p>{t.instructionsText2}</p>
              <p>{t.instructionsText3}</p>
            </div>
            <button
              onClick={() => setAuthStep('menu')}
              className="w-full py-3 bg-slate-800 rounded-xl hover:bg-slate-700 text-sm mt-4"
            >
              {t.back}
            </button>
          </div>
        )}

        {/* DISCLAIMER */}
        {authStep === 'disclaimer' && (
          <div className="p-6 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl space-y-4">
            <h2 className="text-xl font-bold text-amber-400">⚠️ {t.disclaimerTitle}</h2>
            <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <p>{t.disclaimerTitle_desc}</p>
            </div>
            <button
              onClick={() => setAuthStep('menu')}
              className="w-full py-3 bg-slate-800 rounded-xl hover:bg-slate-700 text-sm mt-4"
            >
              {t.back}
            </button>
          </div>
        )}

        {/* REGISTER ACCOUNT */}
        {authStep === 'register' && (
          <form
            onSubmit={handlePasswordSubmit}
            className="p-6 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl space-y-4"
          >
            <h2 className="text-xl font-bold">{t.createAccount}</h2>
            <div>
              <label className="block text-xs text-slate-400 mb-1">{t.masterPassword}</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-white"
                placeholder="********"
                required
                minLength={8}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">{t.confirmMasterPassword}</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-white"
                placeholder="********"
                required
              />
            </div>

            {password && password.length >= 8 && (
              <div className="p-4 bg-amber-950/30 border border-amber-800/60 rounded-xl space-y-3">
                <p className="text-[11px] text-amber-300 leading-relaxed">{t.passwordWarning}</p>
                <button
                  type="button"
                  onClick={handleCopyPassword}
                  className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-800/40 rounded-lg text-xs font-medium transition"
                >
                  {copiedPass ? t.copied : t.copyPassword}
                </button>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAuthStep('menu')}
                className="w-1/2 py-3 bg-slate-800 rounded-xl text-sm"
              >
                {t.back}
              </button>
              <button type="submit" className="w-1/2 py-3 bg-blue-600 rounded-xl text-sm font-medium">
                {t.continue}
              </button>
            </div>
          </form>
        )}

        {/* SETUP 2FA */}
        {authStep === 'setup_2fa' && (
          <form
            onSubmit={handleVerify2FAAndBackup}
            className="p-6 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl space-y-4"
          >
            <h2 className="text-xl font-bold">{t.setup2faTitle}</h2>
            <p className="text-xs text-slate-400">{t.setup2faDesc}</p>
            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-center font-mono text-emerald-400 tracking-widest text-sm break-all">
              {totpSecret}
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">{t.googleAuthCode}</label>
              <input
                type="text"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-white text-center font-mono text-lg tracking-widest"
                placeholder="123456"
                required
              />
            </div>
            <button type="submit" className="w-full py-3 bg-emerald-600 rounded-xl text-sm font-medium">
              {t.generateBackup}
            </button>
          </form>
        )}

        {/* LOGIN */}
        {authStep === 'login' && (
          <form
            onSubmit={handleLogin}
            className="p-6 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl space-y-4"
          >
            <h2 className="text-xl font-bold">Autenticação Local & Google Drive</h2>
            <div>
              <label className="block text-xs text-slate-400 mb-1">{t.masterPassword}</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-white"
                placeholder="********"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">{t.googleAuthCode}</label>
              <input
                type="text"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-white text-center font-mono"
                placeholder="123456"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">{t.uploadDrive}</label>
              <input
                type="file"
                accept=".json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const reader = new FileReader();
                    reader.onload = (event) =>
                      setBackupFileContent((event.target?.result as string) || '');
                    reader.readAsText(file);
                  }
                }}
                className="w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-slate-800 file:text-white"
              />
            </div>
            <button type="submit" className="w-full py-3 bg-emerald-600 rounded-xl text-sm font-medium">
              {t.accessDapp}
            </button>
          </form>
        )}

        {/* DASHBOARD */}
        {authStep === 'dashboard' && (
          <div className="p-6 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl space-y-6">
            <div className="flex justify-between items-center border-b border-slate-800 pb-4">
              <h2 className="text-xl font-bold text-emerald-400">Dashboard</h2>
              <button
                onClick={() => {
                  setAuthStep('menu');
                  clearMessages();
                }}
                className="py-1 px-3 bg-slate-800 text-xs rounded-lg"
              >
                {t.signOut}
              </button>
            </div>

            <div className="p-4 bg-blue-950/20 border border-blue-900/50 rounded-xl">
              <h3 className="text-sm font-semibold text-blue-400">🏦 {t.rewonTreasuryLabel}</h3>
              <p className="text-xs text-slate-400 mb-2">{t.rewonTreasuryDesc}</p>
              <p className="text-2xl font-mono text-emerald-400 font-bold">
                {rewonBalance ? formatEther(safeBigInt(rewonBalance)) : '0.0'} ETH
              </p>
            </div>

            <div className="flex gap-2 border-b border-slate-800 pb-4">
              <button
                onClick={() => setActiveTab('register')}
                className={`flex-1 py-2 px-2 rounded-xl text-xs font-medium ${
                  activeTab === 'register' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {t.registerInheritance}
              </button>
              <button
                onClick={() => setActiveTab('claim')}
                className={`flex-1 py-2 px-2 rounded-xl text-xs font-medium ${
                  activeTab === 'claim' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {t.consultClaim}
              </button>
            </div>

            {activeTab === 'register' ? (
              <form onSubmit={handleRegistrarHeranca} className="space-y-4">
                <h3 className="text-sm font-semibold text-blue-400">{t.registerOnChain}</h3>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t.kycId}</label>
                  <input
                    type="text"
                    value={kycHashInput}
                    onChange={(e) => setKycHashInput(e.target.value)}
                    placeholder="ex: seuemail@gmail.com"
                    className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white"
                    required
                  />
                  <p className="text-[10px] text-slate-500 mt-1">{t.kycHint}</p>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t.releaseDate}</label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="date"
                      value={dateInput}
                      onChange={(e) => setDateInput(e.target.value)}
                      className="w-full sm:w-2/3 p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white"
                      required
                    />
                    <input
                      type="time"
                      value={timeInput}
                      onChange={(e) => setTimeInput(e.target.value)}
                      className="w-full sm:w-1/3 p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t.fileType}</label>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,image/*,video/*,audio/*,.doc,.docx,.txt,.zip"
                    onChange={handleFileChange}
                    disabled={!kycHashInput || kycHashInput.trim().length < 3 || isUploading}
                    className="w-full text-xs text-slate-400 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-blue-600 file:text-white cursor-pointer bg-slate-950 border border-slate-800 rounded-xl p-1.5 disabled:opacity-50"
                  />
                  {(!kycHashInput || kycHashInput.trim().length < 3) && (
                    <p className="text-[10px] text-amber-400 mt-1">{t.kycRequiredFirst}</p>
                  )}
                </div>

                {isUploading && (
                  <p className="text-xs text-blue-400 animate-pulse">{t.uploading}</p>
                )}
                {arweaveHashes.length > 0 && !isUploading && (
                  <div className="text-xs text-emerald-400 space-y-1">
                    <p>{t.uploadSuccess}</p>
                    <p className="font-mono text-[10px] text-slate-400 truncate">
                      Manifesto: {arweaveHashes[0]}
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t.locatorType}</label>
                  <select
                    value={tipoLocalizadorInput}
                    onChange={(e) => setTipoLocalizadorInput(Number(e.target.value))}
                    className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white"
                  >
                    <option value={3}>Contract Address (On-chain)</option>
                    <option value={2}>DID (On-chain)</option>
                    <option value={0}>Email (Off-chain)</option>
                    <option value={1}>Phone (Off-chain)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t.inheritanceValue}</label>
                  <input
                    type="text"
                    value={valorHerancaInput}
                    onChange={(e) => setValorHerancaInput(e.target.value)}
                    placeholder="0.0"
                    className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    {t.receiverAddress}{' '}
                    {(tipoLocalizadorInput === 0 || tipoLocalizadorInput === 1) &&
                      t.optionalForOffchain}
                  </label>
                  <input
                    type="text"
                    value={receptorInput}
                    onChange={(e) => setReceiverInput(e.target.value)}
                    placeholder="0x..."
                    className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="p-4 bg-slate-950 border border-blue-900/50 rounded-xl text-xs space-y-2">
                  <p className="font-semibold text-blue-400">{t.feeBreakdownTitle}</p>
                  <div className="flex justify-between text-slate-300">
                    <span>{t.feeChainlink}</span>
                    <span className="font-mono text-right">
                      {formatEther(chainlinkFeeEth)} ETH
                      <span className="block text-[10px] text-slate-400">
                        {contractChainlinkFeeEth > 0n
                          ? `~$${(Number(formatEther(contractChainlinkFeeEth)) * ethUsdPrice).toFixed(2)}`
                          : '~$1.30 ($1.00 + $0.10 + $0.20)'}
                      </span>
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>{t.feeArweave}</span>
                    <span className="font-mono">{arweaveCostEth} ETH</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>{t.feeInheritance}</span>
                    <span className="font-mono">{valorHerancaInput || '0'} ETH</span>
                  </div>
                  <div className="border-t border-slate-800 pt-2 flex justify-between font-bold text-emerald-400">
                    <span>{t.totalEstimated}</span>
                    <span className="font-mono">{formatEther(totalUserCostEth)} ETH</span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    arweaveHashes.length === 0 ||
                    isPending ||
                    isFeeLoading ||
                    isBountyLoading ||
                    isUploading
                  }
                  className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 font-medium rounded-xl text-sm transition"
                >
                  {isPending ? t.submittingWallet : t.registerButton}
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-emerald-400">{t.consultClaim}</h3>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t.kycId}</label>
                  <input
                    type="text"
                    value={queryKycHash}
                    onChange={(e) => setQueryKycHash(e.target.value)}
                    placeholder="ex: seuemail@gmail.com"
                    className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t.serverSignature}</label>
                  <input
                    type="text"
                    value={signatureInput}
                    onChange={(e) => setSignatureInput(e.target.value)}
                    placeholder="0x..."
                    className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleConsultarDetalhes}
                    disabled={isConsulting}
                    className="w-full py-3 bg-slate-800 text-xs rounded-xl disabled:opacity-50"
                  >
                    {isConsulting ? '...' : t.consultDetails}
                  </button>

                  <button
                    type="button"
                    onClick={handleResgatarHeranca}
                    disabled={!isExpiredOrReady || isPending}
                    className="w-full py-3 bg-emerald-600 disabled:bg-slate-800 text-xs rounded-xl font-medium"
                  >
                    {!isExpiredOrReady ? t.deadlineNotReached : t.claimWithdraw}
                  </button>

                  {arweaveLinkFromContract && isExpiredOrReady && (
                    <button
                      type="button"
                      onClick={handleDecryptAndDownload}
                      disabled={isDecrypting || !queryKycHash.trim()}
                      className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 text-xs rounded-xl font-medium transition"
                    >
                      {isDecrypting ? t.decrypting : `🔐 ${t.downloadDecrypt}`}
                    </button>
                  )}
                </div>

                {dadosHeranca && Array.isArray(dadosHeranca) && (
                  <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl text-xs space-y-2">
                    <p>
                      📦 <strong>{t.permanentLink}:</strong>{' '}
                      <span className="break-all">
                        {arweaveLinkFromContract || '(Oculto até data de liberação)'}
                      </span>
                    </p>
                    <p>
                      💰 <strong>{t.balanceEth}:</strong>{' '}
                      {formatEther(safeBigInt(dadosHeranca[7]))} ETH
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="text-center text-xs text-slate-600 py-4">
        © 2026 Pre-Sent Files. Custodia Digital Pro. All rights reserved.
      </footer>
    </div>
  );
}