import { createPublicClient, createWalletClient, http } from "viem";
import { hardhat } from "viem/chains"; // Ou Base / Base Sepolia em produção
import { privateKeyToAccount } from "viem/accounts";
import { HERANCA_DIGITAL_ADDRESS, HERANCA_DIGITAL_ABI } from "../src/contracts/HerancaDigitalConfig";
import { ALERT_EMAIL_MESSAGE } from "../src/alertMessage";

async function runCommunityBot() {
  const RPC_URL = "http://127.0.0.1:8545";
  const publicClient = createPublicClient({ chain: hardhat, transport: http(RPC_URL) });
  
  // Carteira do bot (financiada para pagar o gás da transação de disparo)
  const botAccount = privateKeyToAccount("0x47e179ec197488593b187f80a80eb0da91f1b9d13f8733639f19c30a34926a" as `0x${string}`);
  const walletClient = createWalletClient({ account: botAccount, chain: hardhat, transport: http(RPC_URL) });

  console.log(`🤖 Community Bot active with address: ${botAccount.address}`);

  // O bot escuta eventos ou verifica periodicamente o estado das heranças
  // Quando deteta que a data de liberação chegou e o alerta ainda não foi disparado:
  
  const kycHashExemplo = "0x..."; // Hash da herança a monitorizar

  try {
    console.log("🔍 Checking pending inheritances...");

    // 1. O bot executa a transação on-chain para resgatar o bounty
    /* 
    const txHash = await walletClient.writeContract({
      address: HERANCA_DIGITAL_ADDRESS,
      abi: HERANCA_DIGITAL_ABI,
      functionName: "dispararAlerta",
      args: [kycHashExemplo],
    });
    console.log(`✅ Alert triggered on-chain! Tx: ${txHash}`);
    */

    // 2. Assim que o alerta é confirmado on-chain com sucesso, 
    // o bot envia a notificação oficial ao herdeiro contendo a mensagem estrita:
    console.log("----------------------------------------");
    console.log("📢 DISPATCHING SECURE ALERT TO HEIR:");
    console.log(ALERT_EMAIL_MESSAGE);
    console.log("----------------------------------------");

  } catch (error) {
    console.error("❌ Error running bot cycle:", error);
  }
}

runCommunityBot();