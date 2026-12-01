import { createPublicClient, formatEther, getAddress, http, parseAbi } from "viem";
import { base } from "viem/chains";

const SPLITTER_ADDRESS = getAddress(
  (
    process.env.REWON_SPLITTER_ADDRESS ||
    "0x83a04b97cc428550968bf6b6d323ae6c4548bf71"
  ).toLowerCase()
);

const ABI = parseAbi([
  "function saqueMinimoWei() external view returns (uint256)",
  "function podeExecutarPagamento() external view returns (bool elegivel, uint256 disponivel)",
]);

async function main() {
  const client = createPublicClient({
    chain: base,
    transport: http(process.env.BASE_RPC_URL || "https://mainnet.base.org"),
  });

  const [saqueMinimoWei, [elegivel, disponivel]] = await Promise.all([
    client.readContract({
      address: SPLITTER_ADDRESS,
      abi: ABI,
      functionName: "saqueMinimoWei",
    }),
    client.readContract({
      address: SPLITTER_ADDRESS,
      abi: ABI,
      functionName: "podeExecutarPagamento",
    }),
  ]);

  console.log("=== Estado do RewonTreasurySplitter ===");
  console.log("Splitter:", SPLITTER_ADDRESS);
  console.log("saqueMinimoWei:", saqueMinimoWei.toString(), `(${formatEther(saqueMinimoWei)} ETH)`);
  console.log("disponivel:", disponivel.toString(), `(${formatEther(disponivel)} ETH)`);
  console.log("elegivel:", elegivel);

  if (!elegivel && disponivel < saqueMinimoWei) {
    const faltaWei = saqueMinimoWei - disponivel;
    // Estimativa com base no ganho por registo observado (~0.00005848 ETH)
    const ganhoPorRegistroEstimado = 58_487_398_889_999n;
    const registrosEstimados =
      (faltaWei + ganhoPorRegistroEstimado - 1n) / ganhoPorRegistroEstimado;

    console.log("Falta atingir:", faltaWei.toString(), `(${formatEther(faltaWei)} ETH)`);
    console.log("Registos adicionais estimados:", registrosEstimados.toString());
  }
}

main().catch((err) => {
  console.error("Erro ao consultar splitter:", err);
  process.exitCode = 1;
});