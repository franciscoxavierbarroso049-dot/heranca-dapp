import hre from "hardhat";
import { createWalletClient, formatEther, http, isAddress, publicActions } from "viem";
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

  // ── Parâmetros do constructor de HerancaDigital (Base Mainnet) ──────────────
  const priceFeedAddress = "0x71041dddad3595F9CEd3DcCFBe3D1F4b0a16Bb70"; // Chainlink ETH/USD Base Mainnet
  const feeRecipient = account.address; // Substitui pelo endereço 0x... da carteira administrativa
  const serverValidator = account.address; // Substitui pelo endereço 0x... do serverValidator
  const initialOwner = account.address; // Substitui pelo endereço 0x... do owner inicial (Ownable2Step)
  const rewonTreasury = account.address; // Substitui pelo endereço 0x... da Tesouraria Rewon
  // ───────────────────────────────────────────────────────────────────────────

  if (
    !isAddress(priceFeedAddress) ||
    !isAddress(feeRecipient) ||
    !isAddress(serverValidator) ||
    !isAddress(initialOwner) ||
    !isAddress(rewonTreasury)
  ) {
    throw new Error("Um ou mais endereços do construtor são inválidos.");
  }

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

  console.log("=== Pre-Sent Files — Deploy HerancaDigital (Base Mainnet) ===");
  console.log("Deployer / Signer:", account.address);
  console.log("Saldo ETH:", formatEther(balance));
  console.log("priceFeed:", priceFeedAddress);
  console.log("feeRecipient:", feeRecipient);
  console.log("serverValidator:", serverValidator);
  console.log("initialOwner:", initialOwner);
  console.log("rewonTreasury:", rewonTreasury);

  if (balance === 0n) {
    throw new Error("Saldo ETH insuficiente na carteira para pagar o gás.");
  }

  const artifact = await hre.artifacts.readArtifact("HerancaDigital");
  const args = [
    priceFeedAddress,
    feeRecipient,
    serverValidator,
    initialOwner,
    rewonTreasury,
  ] as const;

  const hash = await client.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode as `0x${string}`,
    args: [...args],
  });

  console.log("Hash da transação:", hash);

  const receipt = await client.waitForTransactionReceipt({ hash });

  console.log("\nDeploy concluído com sucesso!");
  console.log("Endereço do contrato:", receipt.contractAddress);
  console.log(
    `\nComando para verificar no Basescan:\nnpx hardhat verify --network baseMainnet ${receipt.contractAddress} ${args.join(" ")}`
  );
}

main().catch((err) => {
  console.error("Erro no deploy:", err);
  process.exitCode = 1;
});