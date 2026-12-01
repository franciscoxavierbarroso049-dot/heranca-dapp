import hre from "hardhat";
import { createWalletClient, getAddress, http, publicActions } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

async function main() {
  const rpcUrl = process.env.BASE_RPC_URL || "https://mainnet.base.org";
  const rawPrivateKey = process.env.PRIVATE_KEY || "";

  const normalizedKey = rawPrivateKey.startsWith("0x")
    ? (rawPrivateKey as `0x${string}`)
    : (`0x${rawPrivateKey}` as `0x${string}`);

  if (!rawPrivateKey || normalizedKey.slice(2) === "0".repeat(64)) {
    throw new Error("PRIVATE_KEY inválida ou em falta no .env.backend");
  }

  const account = privateKeyToAccount(normalizedKey);

  const herancaDigitalAddress = getAddress(
    process.env.HERANCA_DIGITAL_ADDRESS ||
      "0x7aa6c51cc5ff996763dcb0e419593cb20af1d7cc"
  );
  const splitterAddress = getAddress(
    process.env.REWON_SPLITTER_ADDRESS ||
      "0x83a04b97cc428550968bf6b6d323ae6c4548bf71"
  );

  const client = createWalletClient({
    account,
    chain: base,
    transport: http(rpcUrl),
  }).extend(publicActions);

  const chainId = await client.getChainId();
  if (chainId !== 8453) {
    throw new Error(`Rede errada (chainId ${chainId}). Esperado 8453 (Base Mainnet).`);
  }

  const artifact = await hre.artifacts.readArtifact("HerancaDigital");

  console.log("=== Passo 2: Atualizar rewonTreasury no HerancaDigital ===");
  console.log("Carteira Owner:", account.address);
  console.log("Contrato HerancaDigital:", herancaDigitalAddress);
  console.log("Novo rewonTreasury (Splitter):", splitterAddress);

  const hash = await client.writeContract({
    address: herancaDigitalAddress,
    abi: artifact.abi,
    functionName: "setRewonTreasury",
    args: [splitterAddress],
    account,
  });

  console.log("Hash da transação:", hash);
  const receipt = await client.waitForTransactionReceipt({ hash });
  console.log("Concluído com sucesso! Status:", receipt.status);
}

main().catch((err) => {
  console.error("Erro ao executar o Passo 2:", err);
  process.exitCode = 1;
});