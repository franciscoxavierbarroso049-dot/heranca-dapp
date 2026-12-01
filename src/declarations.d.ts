declare module '*.css';
declare module '*.scss';
declare module '@rainbow-me/rainbowkit';
declare module 'crypto-js';

// Declarações de módulos do Irys SDK para evitar erros de compilação no TypeScript
declare module '@irys/web-upload';
declare module '@irys/web-upload-ethereum';
declare module '@irys/web-upload-ethereum-viem-v2';

import { Buffer as BufferType } from 'buffer';

declare global {
  interface Window {
    ethereum?: any;
  }
  var Buffer: typeof BufferType;
}

export {};