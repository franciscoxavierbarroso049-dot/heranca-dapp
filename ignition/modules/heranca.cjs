import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("HerancaDigitalModule", (m) => {
  // Parâmetros iniciais ou contas padrão do Hardhat
  const initialPrice = 3000n * 10n ** 8n;

  // 1. Mock Price Feed
  const mockV3Aggregator = m.contract("MockV3Aggregator", [8, initialPrice]);

  // Contas de exemplo (pode ajustar conforme necessário)
  const feeRecipient = m.getAccount(1);
  const serverValidator = m.getAccount(2);
  const owner = m.getAccount(0);

  // 2. HerancaDigital
  const herancaDigital = m.contract("HerancaDigital", [
    mockV3Aggregator,
    feeRecipient,
    serverValidator,
    owner,
  ]);

  return { mockV3Aggregator, herancaDigital };
});