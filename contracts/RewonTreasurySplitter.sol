// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IHerancaDigitalTreasury {
    function totalTreasuryReservado() external view returns (uint256);
    function sacarFundoManutencao(address payable _destino, uint256 _valor) external;
}

/**
 * @title RewonTreasurySplitter
 * @notice Liberta os fundos da Tesouraria Rewon de forma autónoma e sem dono humano.
 *         Recompensa o bot que executa a distribuição com uma percentagem justa (ex.: 2% = 200 bps)
 *         e envia o restante diretamente para os destinos fixos da Rewon.
 */
contract RewonTreasurySplitter is ReentrancyGuard {
    IHerancaDigitalTreasury public immutable herancaDigital;

    address payable public immutable destinoRewonPrincipal;
    address payable public immutable destinoRewonSecundario;

    // 10_000 bps = 100%. Ex.: 200 bps = 2% para o bot; 9800 bps = 98% para a Rewon
    uint256 public immutable recompensaBotBps;
    uint256 public immutable proporcaoPrincipalBps;
    uint256 public immutable saqueMinimoWei;

    event FundosRewonDistribuidos(
        uint256 totalSacado,
        uint256 recompensaBot,
        uint256 valorDestinoPrincipal,
        uint256 valorDestinoSecundario,
        address indexed botExecutor
    );

    constructor(
        address _herancaDigital,
        address payable _destinoRewonPrincipal,
        address payable _destinoRewonSecundario,
        uint256 _recompensaBotBps,
        uint256 _proporcaoPrincipalBps,
        uint256 _saqueMinimoWei
    ) {
        require(_herancaDigital != address(0), "HerancaDigital invalido");
        require(
            _destinoRewonPrincipal != address(0) && _destinoRewonSecundario != address(0),
            "Destinos da Rewon invalidos"
        );
        require(_recompensaBotBps <= 1000, "Comissao do bot muito alta (max 10%)");
        require(_proporcaoPrincipalBps <= 10_000, "Proporcao invalida");

        herancaDigital = IHerancaDigitalTreasury(_herancaDigital);
        destinoRewonPrincipal = _destinoRewonPrincipal;
        destinoRewonSecundario = _destinoRewonSecundario;
        recompensaBotBps = _recompensaBotBps;
        proporcaoPrincipalBps = _proporcaoPrincipalBps;
        saqueMinimoWei = _saqueMinimoWei;
    }

    /// @notice Consulta a reserva atual no HerancaDigital e se já atinge o mínimo.
    function podeExecutarPagamento() external view returns (bool elegivel, uint256 disponivel) {
        disponivel = herancaDigital.totalTreasuryReservado();
        elegivel = disponivel >= saqueMinimoWei && disponivel > 0;
    }

    /// @notice Qualquer bot pode chamar quando o saldo acumulado atingir o mínimo.
    function executarPagamentoRewon() external nonReentrant {
        uint256 disponivel = herancaDigital.totalTreasuryReservado();
        require(disponivel >= saqueMinimoWei && disponivel > 0, "Saldo abaixo do minimo para liberar");

        uint256 saldoAntes = address(this).balance;

        // 1. Retira o saldo reservado da Rewon para este contrato
        herancaDigital.sacarFundoManutencao(payable(address(this)), disponivel);

        uint256 totalRecebido = address(this).balance - saldoAntes;
        require(totalRecebido > 0, "Nenhum saldo recebido da tesouraria");

        // 2. Calcula a recompensa justa do bot
        uint256 recompensaBot = (totalRecebido * recompensaBotBps) / 10_000;
        uint256 restanteRewon = totalRecebido - recompensaBot;

        // 3. Divide o restante da Rewon entre destino principal e secundário (sem perda de wei)
        uint256 partePrincipal = (restanteRewon * proporcaoPrincipalBps) / 10_000;
        uint256 parteSecundaria = restanteRewon - partePrincipal;

        // 4. Pagamentos atómicos
        if (recompensaBot > 0) {
            (bool okBot, ) = payable(msg.sender).call{value: recompensaBot}("");
            require(okBot, "Falha ao pagar recompensa ao bot");
        }

        if (partePrincipal > 0) {
            (bool okPrincipal, ) = destinoRewonPrincipal.call{value: partePrincipal}("");
            require(okPrincipal, "Falha ao enviar para destino principal");
        }

        if (parteSecundaria > 0) {
            (bool okSecundario, ) = destinoRewonSecundario.call{value: parteSecundaria}("");
            require(okSecundario, "Falha ao enviar para destino secundario");
        }

        emit FundosRewonDistribuidos(
            totalRecebido,
            recompensaBot,
            partePrincipal,
            parteSecundaria,
            msg.sender
        );
    }

    receive() external payable {}
}