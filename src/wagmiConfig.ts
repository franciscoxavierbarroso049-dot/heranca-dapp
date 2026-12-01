import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { base, baseSepolia, localhost } from 'wagmi/chains';

// Insira aqui o seu Project ID obtido no WalletConnect Cloud
const WALLET_CONNECT_PROJECT_ID = 'f9fb6a1eafcea2cd91dbf618b619fce1'; 

export const config = getDefaultConfig({
  appName: 'Pre-Sent Files',
  projectId: WALLET_CONNECT_PROJECT_ID,
  chains: [
    localhost,    // Rede local do Hardhat (para os testes atuais)
    baseSepolia,  // Testnet
    base,         // Mainnet da Base
  ],
  ssr: true, // Defina como false se não usar Server-Side Rendering (Vite puro geralmente usa false)
});