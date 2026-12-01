// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface AggregatorV3Interface {
    function latestRoundData()
        external
        view
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        );
}

/**
 * @title HerancaDigital
 * @notice Herança digital autónoma com taxa fixa em USD, sistema de incentivos
 *         (bounty) para bots de alerta via Chainlink e Tesouraria Descentralizada Rewon.
 * @dev Destinado à Base (Chain ID 8453).
 *
 * Fluxo:
 *  1. Emissor regista (paga taxa Admin + Taxa Rewon + deposita herança + bounty).
 *  2. Após `dataLiberacao`, qualquer bot pode chamar `dispararAlerta` e receber o bounty.
 *  3. O herdeiro resgata com prova adequada ao tipo de localizador.
 *  4. O emissor pode cancelar ANTES do alerta ser disparado (devolve tudo).
 */
contract HerancaDigital is Ownable2Step, Pausable, ReentrancyGuard {
    using ECDSA for bytes32;
    using MessageHashUtils for bytes32;
    using SafeERC20 for IERC20;

    enum FileType {
        PDF_IMAGEM,
        VIDEO_AUDIO
    }

    enum LocalizadorType {
        EMAIL,
        TELEFONE,
        DID,
        CONTRACT_ADDRESS
    }

    struct Heranca {
        uint256 dataLiberacao;
        uint256 saldoEth;
        uint256 bountyEth;
        address emissor;
        address addressReceptor;
        string ipfsHash;
        FileType tipoArquivo;
        LocalizadorType tipoLocalizador;
        bool resgatada;
        bool cancelada;
        bool alertaDisparado;
    }

    address payable public feeRecipient;
    address public serverValidator;
    AggregatorV3Interface public priceFeed;
    address public rewonTreasury;

    // Taxas divididas em USD (8 decimais = formato Chainlink):
    // $1.00 Admin + $0.10 Rewon + $0.20 Bounty
    uint256 public constant TAXA_ADMIN_USD_8_DECIMAIS = 1e8;
    uint256 public constant TAXA_REWON_USD_8_DECIMAIS = 1e7;
    uint256 public constant BOUNTY_EM_USD_8_DECIMAIS  = 2e7;

    uint256 public totalReservado;
    uint256 public totalTreasuryReservado;

    uint256 public constant VALIDADE_ASSINATURA = 1 hours;
    uint256 public constant JANELA_EXPIRACAO_RESGATE = 3650 days;
    uint256 public constant PRECO_MIN = 1e6;
    uint256 public constant PRECO_MAX = 1e30;

    mapping(bytes32 => Heranca) private herancas;

    event HerancaRegistada(
        bytes32 indexed kycHash,
        string ipfsHash,
        uint256 dataLiberacao,
        FileType tipoArquivo,
        LocalizadorType tipoLocalizador,
        uint256 taxaAdminPaga,
        uint256 taxaRewonRetida,
        uint256 saldoGuardado,
        uint256 bountyGuardado,
        address indexed emissor,
        address addressReceptor
    );

    event AlertaDisparado(
        bytes32 indexed kycHash,
        address indexed botExecutor,
        uint256 recompensaPaga,
        uint256 dataLiberacao
    );

    event HerancaResgatada(
        bytes32 indexed kycHash,
        address indexed herdeiro,
        string ipfsHash,
        uint256 valorResgatado
    );

    event HerancaCancelada(bytes32 indexed kycHash, uint256 valorDevolvido);
    event CarteiraTaxaAtualizada(address indexed novaCarteira);
    event ServidorValidadorAtualizado(address indexed novoServidor);
    event HerancaExpirada(bytes32 indexed kycHash, address indexed emissor, uint256 valorDevolvido);
    event BountyDevolvidoAoEmissor(bytes32 indexed kycHash, uint256 valorDevolvido);
    event RewonTreasuryAtualizada(address indexed novaCarteira);
    event FundoManutencaoSacado(address indexed destino, uint256 valor);

    constructor(
        address _priceFeedAddress,
        address _feeRecipient,
        address _serverValidator,
        address _initialOwner,
        address _rewonTreasury
    ) Ownable(_initialOwner) {
        require(
            _priceFeedAddress != address(0) &&
            _feeRecipient != address(0) &&
            _serverValidator != address(0) &&
            _initialOwner != address(0) &&
            _rewonTreasury != address(0),
            "Enderecos invalidos"
        );

        priceFeed       = AggregatorV3Interface(_priceFeedAddress);
        feeRecipient    = payable(_feeRecipient);
        serverValidator = _serverValidator;
        rewonTreasury   = _rewonTreasury;
    }

    function setServerValidator(address _novoServidor) external onlyOwner {
        require(_novoServidor != address(0), "Endereco invalido");
        serverValidator = _novoServidor;
        emit ServidorValidadorAtualizado(_novoServidor);
    }

    function setFeeRecipient(address payable _novaCarteira) external onlyOwner {
        require(_novaCarteira != address(0), "Endereco invalido");
        feeRecipient = _novaCarteira;
        emit CarteiraTaxaAtualizada(_novaCarteira);
    }

    function setRewonTreasury(address _novaCarteira) external onlyOwner {
        require(_novaCarteira != address(0), "Endereco invalido");
        rewonTreasury = _novaCarteira;
        emit RewonTreasuryAtualizada(_novaCarteira);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /// @notice Recupera apenas ETH órfão (excesso sobre totalReservado + totalTreasuryReservado).
    function rescueETH(address payable _to) external onlyOwner nonReentrant {
        require(_to != address(0), "Endereco invalido");
        uint256 balance = address(this).balance;
        require(balance > totalReservado + totalTreasuryReservado, "Nada a resgatar");
        uint256 sobra = balance - totalReservado - totalTreasuryReservado;
        (bool ok, ) = _to.call{value: sobra}("");
        require(ok, "Falha ao transferir");
    }

    /// @notice Apenas a Tesouraria Rewon (`rewonTreasury`) pode levantar os fundos acumulados.
    function sacarFundoManutencao(address payable _destino, uint256 _valor) external nonReentrant {
        require(msg.sender == rewonTreasury, "Apenas a Tesouraria Rewon");
        require(_destino != address(0), "Endereco invalido");
        require(_valor > 0 && _valor <= totalTreasuryReservado, "Valor invalido ou saldo insuficiente");
        require(address(this).balance >= _valor, "Saldo ETH insuficiente no contrato");

        totalTreasuryReservado -= _valor;

        (bool success, ) = _destino.call{value: _valor}("");
        require(success, "Falha ao transferir fundos da tesouraria");

        emit FundoManutencaoSacado(_destino, _valor);
    }

    /// @notice Recupera tokens ERC20 enviados por engano.
    function rescueERC20(address _token, address _to) external onlyOwner nonReentrant {
        require(_token != address(0) && _to != address(0), "Endereco invalido");
        uint256 bal = IERC20(_token).balanceOf(address(this));
        require(bal > 0, "Sem saldo");
        IERC20(_token).safeTransfer(_to, bal);
    }

    function getLatestPrice() public view returns (uint256) {
        (uint80 roundId, int256 price, , uint256 updatedAt, uint80 answeredInRound)
            = priceFeed.latestRoundData();

        require(price > 0, "Preco do Oracle invalido");
        require(updatedAt > 0, "Dados do Oracle incompletos");
        require(updatedAt <= block.timestamp, "Timestamp do Oracle no futuro");
        require(answeredInRound >= roundId, "Round do Oracle incompleto");
        require(block.timestamp - updatedAt < 14_400, "Preco do Oraculo desatualizado");

        uint256 p = uint256(price);
        require(p >= PRECO_MIN && p <= PRECO_MAX, "Preco do Oracle fora de bounds");
        return p;
    }

    function calcularTaxaAdmin() public view returns (uint256) {
        return (TAXA_ADMIN_USD_8_DECIMAIS * 1e18) / getLatestPrice();
    }

    function calcularTaxaRewon() public view returns (uint256) {
        return (TAXA_REWON_USD_8_DECIMAIS * 1e18) / getLatestPrice();
    }

    function calcularTaxaRegistroTotal() public view returns (uint256) {
        return calcularTaxaAdmin() + calcularTaxaRewon();
    }

    function calcularBountyAlerta() public view returns (uint256) {
        return (BOUNTY_EM_USD_8_DECIMAIS * 1e18) / getLatestPrice();
    }

    function consultarHeranca(bytes32 _kycHash)
        public
        view
        returns (
            string memory ipfsHash,
            uint256 dataLiberacao,
            FileType tipoArquivo,
            LocalizadorType tipoLocalizador,
            bool cancelada,
            bool resgatada,
            address addressReceptor,
            uint256 saldoEth,
            bool alertaDisparado
        )
    {
        Heranca storage h = herancas[_kycHash];
        require(h.dataLiberacao > 0, "Nao existe registo para este identificador");

        bool podeVerDetalhes =
            msg.sender == h.emissor ||
            msg.sender == h.addressReceptor ||
            block.timestamp >= h.dataLiberacao;

        return (
            podeVerDetalhes ? h.ipfsHash : "",
            h.dataLiberacao,
            h.tipoArquivo,
            h.tipoLocalizador,
            h.cancelada,
            h.resgatada,
            h.addressReceptor,
            podeVerDetalhes ? h.saldoEth : 0,
            h.alertaDisparado
        );
    }

    function registrarMensagem(
        bytes32 _kycHash,
        string memory _ipfsHash,
        uint256 _dataLiberacao,
        FileType _tipoArquivo,
        LocalizadorType _tipoLocalizador,
        address _addressReceptor
    ) external payable nonReentrant whenNotPaused {
        require(_kycHash != bytes32(0), "Hash identificador invalido");
        require(bytes(_ipfsHash).length > 0, "IPFS hash vazio");
        require(_dataLiberacao > block.timestamp, "A data de liberacao deve ser no futuro");

        if (
            _tipoLocalizador == LocalizadorType.DID ||
            _tipoLocalizador == LocalizadorType.CONTRACT_ADDRESS
        ) {
            require(_addressReceptor != address(0), "addressReceptor obrigatorio");
            require(_addressReceptor != msg.sender, "Emissor nao pode ser herdeiro");
        } else {
            _addressReceptor = address(0);
        }

        Heranca storage anterior = herancas[_kycHash];
        if (anterior.dataLiberacao != 0) {
            require(
                (anterior.cancelada || anterior.resgatada) &&
                anterior.saldoEth == 0,
                "Registro anterior ainda ativo ou com saldo pendente"
            );
        }

        uint256 precoEth       = getLatestPrice();
        uint256 taxaAdmin      = (TAXA_ADMIN_USD_8_DECIMAIS * 1e18) / precoEth;
        uint256 taxaRewon      = (TAXA_REWON_USD_8_DECIMAIS * 1e18) / precoEth;
        uint256 bountyDinamico = (BOUNTY_EM_USD_8_DECIMAIS * 1e18) / precoEth;

        uint256 custoTotal = taxaAdmin + taxaRewon + bountyDinamico;
        require(msg.value >= custoTotal, "Valor insuficiente para taxa e bounty");

        uint256 valorHeranca = msg.value - custoTotal;

        totalReservado += valorHeranca + bountyDinamico;
        totalTreasuryReservado += taxaRewon;

        herancas[_kycHash] = Heranca({
            dataLiberacao:   _dataLiberacao,
            saldoEth:        valorHeranca,
            bountyEth:       bountyDinamico,
            emissor:         msg.sender,
            addressReceptor: _addressReceptor,
            ipfsHash:        _ipfsHash,
            tipoArquivo:     _tipoArquivo,
            tipoLocalizador: _tipoLocalizador,
            resgatada:       false,
            cancelada:       false,
            alertaDisparado: false
        });

        if (taxaAdmin > 0) {
            (bool success, ) = feeRecipient.call{value: taxaAdmin}("");
            require(success, "Falha ao transferir a taxa administrativa");
        }

        emit HerancaRegistada(
            _kycHash,
            _ipfsHash,
            _dataLiberacao,
            _tipoArquivo,
            _tipoLocalizador,
            taxaAdmin,
            taxaRewon,
            valorHeranca,
            bountyDinamico,
            msg.sender,
            _addressReceptor
        );
    }

    function dispararAlerta(bytes32 _kycHash) external nonReentrant {
        Heranca storage h = herancas[_kycHash];

        require(h.dataLiberacao > 0, "Heranca nao encontrada");
        require(!h.alertaDisparado, "Alerta ja foi disparado");
        require(!h.cancelada, "Heranca cancelada pelo emissor");
        require(h.bountyEth > 0, "Sem bounty para pagar");
        require(block.timestamp >= h.dataLiberacao, "Ainda nao chegou a data de liberacao");

        uint256 recompensa = h.bountyEth;
        h.alertaDisparado = true;
        h.bountyEth = 0;

        totalReservado -= recompensa;

        (bool success, ) = payable(msg.sender).call{value: recompensa}("");
        require(success, "Falha ao pagar o bounty ao bot");

        emit AlertaDisparado(_kycHash, msg.sender, recompensa, h.dataLiberacao);
    }

    function cancelarMensagem(bytes32 _kycHash) external nonReentrant whenNotPaused {
        Heranca storage h = herancas[_kycHash];

        require(h.dataLiberacao > 0, "Esta heranca nao existe");
        require(msg.sender == h.emissor, "Apenas o emissor original pode cancelar");
        require(!h.cancelada && !h.resgatada, "Esta heranca ja foi encerrada");
        require(!h.alertaDisparado, "Alerta ja disparado, aguarde resgate do herdeiro");

        uint256 valorDevolucao = h.saldoEth + h.bountyEth;

        h.cancelada = true;
        h.saldoEth  = 0;
        h.bountyEth = 0;

        totalReservado -= valorDevolucao;

        if (valorDevolucao > 0) {
            (bool success, ) = payable(msg.sender).call{value: valorDevolucao}("");
            require(success, "Falha ao devolver o saldo");
        }

        emit HerancaCancelada(_kycHash, valorDevolucao);
    }

    function expirarHeranca(bytes32 _kycHash) external nonReentrant {
        Heranca storage h = herancas[_kycHash];

        require(h.dataLiberacao > 0, "Heranca nao encontrada");
        require(!h.cancelada && !h.resgatada, "Heranca ja encerrada");
        require(h.alertaDisparado, "Alerta ainda nao foi disparado");
        require(
            block.timestamp >= h.dataLiberacao + JANELA_EXPIRACAO_RESGATE,
            "Janela de resgate ainda nao expirou"
        );

        uint256 valorDevolucao = h.saldoEth + h.bountyEth;

        h.cancelada = true;
        h.saldoEth  = 0;
        h.bountyEth = 0;

        totalReservado -= valorDevolucao;

        if (valorDevolucao > 0) {
            (bool success, ) = payable(h.emissor).call{value: valorDevolucao}("");
            require(success, "Falha ao devolver o saldo ao emissor");
        }

        emit HerancaExpirada(_kycHash, h.emissor, valorDevolucao);
    }

    function resgatarHeranca(
        bytes32 _kycHash,
        bytes memory _signature,
        uint256 _deadline
    )
        external
        nonReentrant
        returns (string memory)
    {
        Heranca storage h = herancas[_kycHash];

        require(h.dataLiberacao > 0, "Nenhuma heranca registrada");
        require(!h.cancelada, "Esta heranca foi cancelada pelo emissor");
        require(!h.resgatada, "Esta heranca ja foi resgatada");
        require(block.timestamp >= h.dataLiberacao, "A heranca ainda esta bloqueada");

        LocalizadorType tipo = h.tipoLocalizador;

        if (tipo == LocalizadorType.CONTRACT_ADDRESS) {
            require(msg.sender == h.addressReceptor, "Apenas a carteira designada pode resgatar");
        } else if (tipo == LocalizadorType.DID) {
            require(h.addressReceptor != address(0), "DID controller nao definido");
            require(_deadline >= block.timestamp, "Assinatura expirada");

            bytes32 messageHash = keccak256(
                abi.encodePacked(_kycHash, address(this), block.chainid, msg.sender, _deadline)
            );
            bytes32 ethSignedMessageHash = messageHash.toEthSignedMessageHash();

            bool valid = SignatureChecker.isValidSignatureNow(
                h.addressReceptor,
                ethSignedMessageHash,
                _signature
            );
            require(valid, "Assinatura do controlador do DID invalida");
        } else if (tipo == LocalizadorType.EMAIL || tipo == LocalizadorType.TELEFONE) {
            require(_deadline >= block.timestamp, "Assinatura expirada");

            bytes32 messageHash = keccak256(
                abi.encodePacked(_kycHash, address(this), block.chainid, msg.sender, _deadline)
            );
            bytes32 ethSignedMessageHash = messageHash.toEthSignedMessageHash();

            address signer = ethSignedMessageHash.recover(_signature);
            require(signer == serverValidator, "Assinatura do validador invalida");
        } else {
            revert("Tipo de localizador nao suportado");
        }

        uint256 valorResgate = h.saldoEth;
        string memory ipfs   = h.ipfsHash;

        h.saldoEth  = 0;
        h.resgatada = true;

        uint256 bountyDevolver = 0;
        if (!h.alertaDisparado && h.bountyEth > 0) {
            bountyDevolver = h.bountyEth;
            h.bountyEth    = 0;
        }

        totalReservado -= valorResgate + bountyDevolver;

        if (valorResgate > 0) {
            (bool success, ) = payable(msg.sender).call{value: valorResgate}("");
            require(success, "Falha ao transferir o valor");
        }

        if (bountyDevolver > 0) {
            (bool success, ) = payable(h.emissor).call{value: bountyDevolver}("");
            require(success, "Falha ao devolver bounty ao emissor");
            emit BountyDevolvidoAoEmissor(_kycHash, bountyDevolver);
        }

        emit HerancaResgatada(_kycHash, msg.sender, ipfs, valorResgate);
        return ipfs;
    }
}