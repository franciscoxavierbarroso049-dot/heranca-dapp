import hre from "hardhat";
import {
  createWalletClient,
  formatEther,
  getAddress,
  http,
  keccak256,
  publicActions,
  stringToBytes,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

async function main() {
  const rpcUrl = process.env.BASE_RPC_URL || "https://mainnet.base.org";
  const rawKey = process.env.PRIVATE_KEY || "";

  const normalizedKey = rawKey.startsWith("0x")
    ? (rawKey as `0x${string}`)
    : (`0x${rawKey}` as `0x${string}`);

  if (!rawKey || normalizedKey.slice(2) === "0".repeat(64)) {
    throw new Error("PRIVATE_KEY inválida ou em falta no .env.backend");
  }

  const account = privateKeyToAccount(normalizedKey);
  const herancaDigitalAddress = getAddress(
    (
      process.env.HERANCA_DIGITAL_ADDRESS ||
      "0x7aa6c51cc5ff996763dcb0e419593cb20af1d7cc"
    ).toLowerCase()
  );

  const client = createWalletClient({
    account,
    chain: base,
    transport: http(rpcUrl),
  }).extend(publicActions);

  const chainId = await client.getChainId();
  if (chainId !== 8453) {
    throw new Error(`Rede errada (${chainId}). Esperado 8453 (Base Mainnet).`);
  }

  const artifact = await hre.artifacts.readArtifact("HerancaDigital");

  const valorHeranca = 10_000_000_000_000n; // 0.00001 ETH
  const taxaRegistroTotal = (await client.readContract({
    address: herancaDigitalAddress,
    abi: artifact.abi,
    functionName: "calcularTaxaRegistroTotal",
  })) as bigint;

  const bountyAlerta = (await client.readContract({
    address: herancaDigitalAddress,
    abi: artifact.abi,
    functionName: "calcularBountyAlerta",
  })) as bigint;

  const totalValue = valorHeranca + taxaRegistroTotal + bountyAlerta;

  const kycHash = keccak256(stringToBytes("teste-kyc-anonimo-001"));
  const ipfsHash = "ar://teste-perpetuo-pre-sent-files-001";
  const dataLiberacao = BigInt(Math.floor(Date.now() / 1000) + 3600); // +1 hora
  const tipoArquivo = 0;
  const tipoLocalizador = 0;
  const addressReceptor = account.address;

  console.log("=== Registo Real de Teste na Base Mainnet ===");
  console.log("Remetente:", account.address);
  console.log("Valor herança:", formatEther(valorHeranca), "ETH");
  console.log("Taxas totais:", formatEther(taxaRegistroTotal), "ETH");
  console.log("Bounty alerta:", formatEther(bountyAlerta), "ETH");
  console.log("Total enviado (value):", formatEther(totalValue), "ETH");

  const txHash = await client.writeContract({
    address: herancaDigitalAddress,
    abi: artifact.abi,
    functionName: "registrarMensagem",
    args: [
      kycHash,
      ipfsHash,
      dataLiberacao,
      tipoArquivo,
      tipoLocalizador,
      addressReceptor,
    ],
    value: totalValue,
    account,
  });

  console.log("Hash do registo:", txHash);
  const receipt = await client.waitForTransactionReceipt({ hash: txHash });
  console.log("Registo confirmado! Status:", receipt.status);

  const treasuryReservado = (await client.readContract({
    address: herancaDigitalAddress,
    abi: artifact.abi,
    functionName: "totalTreasuryReservado",
  })) as bigint;

  console.log(
    "totalTreasuryReservado() atual:",
    formatEther(treasuryReservado),
    "ETH"
  );
}

main().catch((err) => {
  console.error("Erro no registo de teste:", err);
  process.exitCode = 1;
});