import { createWalletClient, createPublicClient, http, parseEther, keccak256, toHex, encodePacked } from "viem";
import { hardhat } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { HERANCA_DIGITAL_ADDRESS, HERANCA_DIGITAL_ABI } from "../src/contracts/HerancaDigitalConfig.ts";

// Função auxiliar para avançar o tempo no nó local do Hardhat
async function avancarTempo(publicClient: any, segundos: number) {
  await publicClient.request({
    method: "evm_increaseTime",
    params: [segundos],
  });
  await publicClient.request({
    method: "evm_mine",
    params: [],
  });
}

async function main() {
  console.log("🚀 A iniciar teste E2E ponta-a-ponta na rede local (Contrato Blindado)...\n");

  const RPC_URL = "http://127.0.0.1:8545";
  
  const accountEmissor = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
  const accountValidator = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
  const accountHerdeiro = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c37e9151f4b00dfd");
  const accountBot = privateKeyToAccount("0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a");

  const publicClient = createPublicClient({
    chain: hardhat,
    transport: http(RPC_URL)
  });

  const walletEmissor = createWalletClient({
    account: accountEmissor,
    chain: hardhat,
    transport: http(RPC_URL)
  });

  const walletBot = createWalletClient({
    account: accountBot,
    chain: hardhat,
    transport: http(RPC_URL)
  });

  const walletHerdeiro = createWalletClient({
    account: accountHerdeiro,
    chain: hardhat,
    transport: http(RPC_URL)
  });

  console.log(`👤 Emissor:  ${accountEmissor.address}`);
  console.log(`🤖 Bot:      ${accountBot.address}`);
  console.log(`🎁 Herdeiro: ${accountHerdeiro.address}\n`);

  // 1. Ler taxas atuais do contrato
  console.log("📊 A ler taxas calculadas pelo contrato...");
  const taxaObrigatoria: any = await publicClient.readContract({
    address: HERANCA_DIGITAL_ADDRESS,
    abi: HERANCA_DIGITAL_ABI,
    functionName: "calcularTaxaRegistroTotal",
  });

  const bountyDinamico: any = await publicClient.readContract({
    address: HERANCA_DIGITAL_ADDRESS,
    abi: HERANCA_DIGITAL_ABI,
    functionName: "calcularBountyAlerta",
  });

  const valorPrincipalHeranca = parseEther("1.0");
  const custoTotal = taxaObrigatoria + bountyDinamico + valorPrincipalHeranca;

  // 2. Preparar dados para o registo
  const kycHash = keccak256(toHex(`teste_e2e_${Date.now()}`));
  const ipfsHash = "QmTestIpfsE2EBlindado123";
  
  // Busca o timestamp atual da blockchain para a data de liberação
  const blocoAtual = await publicClient.getBlock();
  const dataLiberacao = blocoAtual.timestamp + 3600n; 
  
  const tipoArquivo = 0;
  const tipoLocalizador = 0;
  const addressReceptor = "0x0000000000000000000000000000000000000000";

  console.log("✍️ A registar a mensagem...");
  const { request: reqRegisto } = await publicClient.simulateContract({
    account: accountEmissor,
    address: HERANCA_DIGITAL_ADDRESS,
    abi: HERANCA_DIGITAL_ABI,
    functionName: "registrarMensagem",
    args: [
      kycHash,
      ipfsHash,
      dataLiberacao,
      tipoArquivo,
      tipoLocalizador,
      addressReceptor,
    ],
    value: custoTotal,
  });
  
  const hashRegisto = await walletEmissor.writeContract(reqRegisto);
  await publicClient.waitForTransactionReceipt({ hash: hashRegisto });
  console.log(`✅ Herança registada com sucesso! Hash: ${hashRegisto}`);

  // 3. Avançar o tempo na rede local
  console.log("⏳ A avançar o tempo na rede local...");
  await avancarTempo(publicClient, 3605);

  // 4. Bot dispara o alerta
  console.log("🤖 Bot a disparar o alerta...");
  const { request: reqAlerta } = await publicClient.simulateContract({
    account: accountBot,
    address: HERANCA_DIGITAL_ADDRESS,
    abi: HERANCA_DIGITAL_ABI,
    functionName: "dispararAlerta",
    args: [kycHash],
  });
  const hashAlerta = await walletBot.writeContract(reqAlerta);
  await publicClient.waitForTransactionReceipt({ hash: hashAlerta });
  console.log(`✅ Alerta disparado pelo bot! Bounty pago. Hash: ${hashAlerta}`);

  // 5. Gerar assinatura off-chain pelo Server Validator
  console.log("✍️ A gerar assinatura do validador para o resgate...");
  
  const blocoAtualResgate = await publicClient.getBlock();
  const deadline = blocoAtualResgate.timestamp + 3600n; 
  
  const chainId = BigInt(hardhat.id);

  const messageHash = keccak256(
    encodePacked(
      ["bytes32", "address", "uint256", "address", "uint256"],
      [kycHash, HERANCA_DIGITAL_ADDRESS, chainId, accountHerdeiro.address, deadline]
    )
  );

  const signature = await accountValidator.signMessage({
    message: { raw: messageHash as `0x${string}` },
  });

  // 6. Forçar saldo do herdeiro e efetuar o resgate
  console.log("💰 A garantir saldo para o herdeiro...");
  // Define o saldo do herdeiro para 100 ETH (valor em hexadecimal) para pagar o gas
  await (publicClient as any).request({
  method: "hardhat_setBalance" as any,
  params: [accountHerdeiro.address, "0x56BC75E2D63100000"], // 100 ETH em hex
});

  console.log("🎁 Herdeiro a resgatar a herança...");
  const { request: reqResgate } = await publicClient.simulateContract({
    account: accountHerdeiro,
    address: HERANCA_DIGITAL_ADDRESS,
    abi: HERANCA_DIGITAL_ABI,
    functionName: "resgatarHeranca",
    args: [kycHash, signature, deadline],
  });

  const hashResgate = await walletHerdeiro.writeContract(reqResgate);
  await publicClient.waitForTransactionReceipt({ hash: hashResgate });
  console.log(`✅ Herança resgatada com sucesso pelo herdeiro! Hash: ${hashResgate}`);

  // 7. Consulta final do estado
  const dadosHeranca: any = await publicClient.readContract({
    address: HERANCA_DIGITAL_ADDRESS,
    abi: HERANCA_DIGITAL_ABI,
    functionName: "consultarHeranca",
    args: [kycHash],
  });

  console.log("----------------------------------------");
  console.log(`📌 IPFS Retornado:        ${dadosHeranca[0]}`);
  console.log(`❌ Cancelada:             ${dadosHeranca[4]}`);
  console.log(`✅ Resgatada:             ${dadosHeranca[5]}`);
  console.log(`🚨 Alerta Disparado:      ${dadosHeranca[8]}`);
  console.log("----------------------------------------");
  console.log("🎉 Teste E2E completo concluído com sucesso absoluto!");
}

main().catch((error) => {
  console.error("❌ Erro no teste E2E:", error);
  process.exitCode = 1;
});