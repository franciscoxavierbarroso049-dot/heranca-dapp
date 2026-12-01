import dotenv from "dotenv";
import hre from "hardhat";
import {
  createWalletClient,
  getAddress,
  http,
  publicActions,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

dotenv.config({ path: ".env.backend" });

const HERANCA_DIGITAL_ADDRESS = getAddress(
  (
    process.env.HERANCA_DIGITAL_ADDRESS ||
    "0x7aa6c51cc5ff996763dcb0e419593cb20af1d7cc"
  ).toLowerCase()
);

async function main() {
  const rpcUrl = process.env.BASE_RPC_URL || "https://mainnet.base.org";
  const rawKey = process.env.PRIVATE_KEY || process.env.BOT_PRIVATE_KEY || "";
  const normalizedKey = rawKey.startsWith("0x")
    ? (rawKey as `0x${string}`)
    : (`0x${rawKey}` as `0x${string}`);

  if (!rawKey || normalizedKey.slice(2) === "0".repeat(64)) {
    throw new Error("Chave privada em falta no .env.backend");
  }

  const account = privateKeyToAccount(normalizedKey);

  // Altera estes dois endereços se quiseres destinos diferentes da carteira de deploy
  const destinoPrincipal = getAddress(
    (process.env.REWON_DESTINO_PRINCIPAL || account.address).toLowerCase()
  );
  const destinoSecundario = getAddress(
    (process.env.REWON_DESTINO_SECUNDARIO || account.address).toLowerCase()
  );

  const recompensaBotBps = 200n; // 2% para o bot
  const proporcaoPrincipalBps = 7000n; // 70% do restante para o destino principal
  const saqueMinimoWei = 10_000_000_000_000n; // 0.00001 ETH

  const client = createWalletClient({
    account,
    chain: base,
    transport: http(rpcUrl),
  }).extend(publicActions);

  const splitterArtifact = await hre.artifacts.readArtifact(
    "RewonTreasurySplitter"
  );

  console.log("=== 1. A fazer deploy do novo RewonTreasurySplitter ===");
  const deployHash = await client.deployContract({
    abi: splitterArtifact.abi,
    bytecode: splitterArtifact.bytecode as `0x${string}`,
    args: [
      HERANCA_DIGITAL_ADDRESS,
      destinoPrincipal,
      destinoSecundario,
      recompensaBotBps,
      proporcaoPrincipalBps,
      saqueMinimoWei,
    ],
    account,
  });

  const deployReceipt = await client.waitForTransactionReceipt({
    hash: deployHash,
  });
  const novoSplitterAddress = getAddress(deployReceipt.contractAddress!);
  console.log("Novo Splitter deployado em:", novoSplitterAddress);

  const herancaArtifact = await hre.artifacts.readArtifact("HerancaDigital");

  console.log("=== 2. A ligar setRewonTreasury no HerancaDigital ===");
  const setHash = await client.writeContract({
    address: HERANCA_DIGITAL_ADDRESS,
    abi: herancaArtifact.abi,
    functionName: "setRewonTreasury",
    args: [novoSplitterAddress],
    account,
  });

  const setReceipt = await client.waitForTransactionReceipt({ hash: setHash });
  console.log("setRewonTreasury status:", setReceipt.status);
  console.log("--------------------------------------------------");
  console.log("COPIA ESTE NOVO SPLITTER_ADDRESS PARA O BOT:");
  console.log(novoSplitterAddress);
  console.log("--------------------------------------------------");
}

main().catch((err) => {
  console.error("Erro:", err);
  process.exitCode = 1;
});