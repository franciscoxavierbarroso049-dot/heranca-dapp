import hre from "hardhat";
import {
  createWalletClient,
  formatEther,
  getAddress,
  http,
  parseEther,
  publicActions,
} from "viem";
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

  // ── Parâmetros do RewonTreasurySplitter (Base Mainnet) ────────────────────
  const herancaDigitalAddress = getAddress("0x4b0dcF904615f28f0142903f803905571967af29");

  // Fase inicial: apenas a carteira administrativa
  const carteiraAdmin = getAddress("0x0ad4307978f1722a1d4849c177371a286982f605");
  const destinoRewonPrincipal = carteiraAdmin;
  const destinoRewonSecundario = carteiraAdmin;

  const recompensaBotBps = 200n; // 2% para o bot que executar
  const proporcaoPrincipalBps = 10000n; // 100% do restante para a carteira administrativa
  const saqueMinimoWei = parseEther("0.0005"); // Mínimo acumulado para compensar o gás do bot
  // ───────────────────────────────────────────────────────────────────────────

  const client = createWalletClient({
    account,
    chain: base,
    transport: http(rpcUrl),
  }).extend(publicActions);

  const chainId = await client.getChainId();
  if (chainId !== 8453) {
    throw new Error(`Rede errada (chainId ${chainId}). Esperado 8453 (Base Mainnet).`);
  }

  const balance = await client.getBalance({ address: account.address });

  console.log("=== Deploy RewonTreasurySplitter (Base Mainnet) ===");
  console.log("Deployer:", account.address);
  console.log("Saldo ETH:", formatEther(balance));
  console.log("HerancaDigital:", herancaDigitalAddress);
  console.log("Destino único (Admin):", carteiraAdmin);

  if (balance === 0n) {
    throw new Error("Saldo ETH insuficiente na carteira para pagar o gás.");
  }

  const artifact = await hre.artifacts.readArtifact("RewonTreasurySplitter");
  const args = [
    herancaDigitalAddress,
    destinoRewonPrincipal,
    destinoRewonSecundario,
    recompensaBotBps,
    proporcaoPrincipalBps,
    saqueMinimoWei,
  ] as const;

  const hash = await client.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode as `0x${string}`,
    args: [...args],
  });

  console.log("Hash da transação:", hash);

  const receipt = await client.waitForTransactionReceipt({ hash });

  console.log("\nRewonTreasurySplitter publicado com sucesso!");
  console.log("Endereço do Splitter:", receipt.contractAddress);
  console.log(
    `\nComando para verificar no Basescan:\nnpx hardhat verify --network baseMainnet ${receipt.contractAddress} ${herancaDigitalAddress} ${destinoRewonPrincipal} ${destinoRewonSecundario} ${recompensaBotBps} ${proporcaoPrincipalBps} ${saqueMinimoWei}`
  );
}

main().catch((err) => {
  console.error("Erro no deploy do Splitter:", err);
  process.exitCode = 1;
});