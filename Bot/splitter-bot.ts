import dotenv from "dotenv";
import {
  createPublicClient,
  createWalletClient,
  formatEther,
  getAddress,
  http,
  parseAbi,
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

const SPLITTER_ADDRESS = getAddress(
  (
    process.env.REWON_SPLITTER_ADDRESS ||
    "0x08f8DFa434E7e2B608Db42d9e3855492fb7985D0"
  ).toLowerCase()
);

// Limite temporário para teste (0.00001 ETH). Após validar, podes subir para o valor de produção.
const MIN_BALANCE_WEI = 10_000_000_000_000n;
const POLL_INTERVAL_MS = 15_000;

const HERANCA_READ_ABI = parseAbi([
  "function totalTreasuryReservado() external view returns (uint256)",
]);

const SPLITTER_ABI = parseAbi([
  "function executarPagamentoRewon() external",
  "event FundosRewonDistribuidos(uint256 totalSacado, uint256 recompensaBot, uint256 valorDestinoPrincipal, uint256 valorDestinoSecundario, address indexed botExecutor)",
]);

function getBotAccount() {
  const rawKey = process.env.BOT_PRIVATE_KEY || process.env.PRIVATE_KEY || "";
  const normalized = rawKey.startsWith("0x")
    ? (rawKey as `0x${string}`)
    : (`0x${rawKey}` as `0x${string}`);

  if (!rawKey || normalized.slice(2) === "0".repeat(64)) {
    throw new Error(
      "Chave privada em falta ou inválida no .env.backend (BOT_PRIVATE_KEY ou PRIVATE_KEY)."
    );
  }
  return privateKeyToAccount(normalized);
}

function buildClients(
  rpcUrl: string,
  account: ReturnType<typeof privateKeyToAccount>
) {
  const transport = http(rpcUrl, { retryCount: 2, timeout: 15_000 });
  return {
    publicClient: createPublicClient({
      chain: base,
      transport,
    }),
    walletClient: createWalletClient({
      account,
      chain: base,
      transport,
    }),
  };
}

async function runBot() {
  const primaryRpc = process.env.BASE_RPC_URL || "https://mainnet.base.org";
  const fallbackRpc = "https://mainnet.base.org";
  const account = getBotAccount();

  let activeRpc = primaryRpc;
  let { publicClient, walletClient } = buildClients(activeRpc, account);

  console.log("=== Bot RewonTreasurySplitter iniciado na Base Mainnet ===");
  console.log("Carteira do Bot:", account.address);
  console.log("RPC inicial:", activeRpc);
  console.log("HerancaDigital:", HERANCA_DIGITAL_ADDRESS);
  console.log("RewonTreasurySplitter:", SPLITTER_ADDRESS);

  let isBusy = false;

  const tick = async () => {
    if (isBusy) return;
    isBusy = true;

    try {
      let reservado: bigint;
      try {
        reservado = await publicClient.readContract({
          address: HERANCA_DIGITAL_ADDRESS,
          abi: HERANCA_READ_ABI,
          functionName: "totalTreasuryReservado",
        });
      } catch (rpcErr) {
        if (activeRpc !== fallbackRpc) {
          console.warn(
            `Falha no RPC (${activeRpc}), a mudar para fallback (${fallbackRpc})...`
          );
          activeRpc = fallbackRpc;
          ({ publicClient, walletClient } = buildClients(activeRpc, account));
          reservado = await publicClient.readContract({
            address: HERANCA_DIGITAL_ADDRESS,
            abi: HERANCA_READ_ABI,
            functionName: "totalTreasuryReservado",
          });
        } else {
          throw rpcErr;
        }
      }

      if (reservado < MIN_BALANCE_WEI || reservado === 0n) {
        console.log(
          `Reserva atual em totalTreasuryReservado(): ${formatEther(
            reservado
          )} ETH (< ${formatEther(MIN_BALANCE_WEI)} ETH). A aguardar...`
        );
        return;
      }

      console.log(
        `Reserva elegível detetada: ${formatEther(
          reservado
        )} ETH. A enviar executarPagamentoRewon()...`
      );

      const { request } = await publicClient.simulateContract({
        address: SPLITTER_ADDRESS,
        abi: SPLITTER_ABI,
        functionName: "executarPagamentoRewon",
        account,
      });

      const txHash = await walletClient.writeContract(request);
      console.log("Transação enviada. Hash:", txHash);

      const receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash,
      });
      console.log("Pagamento Rewon concluído! Status:", receipt.status);
    } catch (err) {
      console.error("Erro no ciclo do bot:", err);
    } finally {
      isBusy = false;
    }
  };

  await tick();
  setInterval(tick, POLL_INTERVAL_MS);
}

runBot().catch((err) => {
  console.error("Falha fatal ao iniciar o bot:", err);
  process.exitCode = 1;
});