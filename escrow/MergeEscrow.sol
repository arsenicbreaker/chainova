// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.30;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract DemoUSD is ERC20 {
    constructor() ERC20("Chainova Local USD", "dUSD") {
        require(block.chainid == 31337, "local only");
        _mint(msg.sender, 1_000_000 * 1e6);
    }

    function decimals() public pure override returns (uint8) { return 6; }
}

abstract contract EscrowCore is ReentrancyGuard {
    using SafeERC20 for IERC20;
    enum State { Empty, Funded, Submitted, Verified, Rejected, Released, Refunded }
    struct Bounty {
        address poster;
        address agent;
        uint64 deadline;
        uint128 amount;
        State state;
        bytes32 revision;
        bytes32 evidence;
    }
    IERC20 public immutable token;
    address public immutable verifier;
    address public immutable treasury;
    uint256 public constant FEE_BPS = 200;
    uint256 public constant REVIEW = 1 days;
    mapping(bytes32 => Bounty) public bounties;

    event Funded(bytes32 indexed id, address indexed poster, address indexed agent, uint128 amount, uint64 deadline);
    event Submitted(bytes32 indexed id, bytes32 revision);
    event Decision(bytes32 indexed id, bytes32 evidence, bool accepted);
    event Released(bytes32 indexed id, uint256 net, uint256 fee);
    event Refunded(bytes32 indexed id, uint256 amount);

    constructor(IERC20 currency, address oracle, address recipient) {
        require(oracle != address(0) && recipient != address(0), "zero role");
        token = currency;
        verifier = oracle;
        treasury = recipient;
    }

    modifier onlyVerifier() {
        require(msg.sender == verifier, "verifier only");
        _;
    }

    function fund(bytes32 key, address agent, uint128 amount, uint64 deadline) external nonReentrant {
        require(key != bytes32(0) && bounties[key].state == State.Empty, "invalid key");
        require(amount > 0 && deadline > block.timestamp && agent != address(0) && agent != address(this), "terms");
        bounties[key] = Bounty(msg.sender, agent, deadline, amount, State.Funded, 0, 0);
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit Funded(key, msg.sender, agent, amount, deadline);
    }

    function submit(bytes32 key, bytes32 revision) external onlyVerifier {
        Bounty storage b = bounties[key];
        require(b.state == State.Funded && block.timestamp <= b.deadline && revision != 0, "invalid submission");
        b.state = State.Submitted;
        b.revision = revision;
        emit Submitted(key, revision);
    }

    function verify(bytes32 key, bytes32 revision, bytes32 evidence, bool accepted) external onlyVerifier {
        Bounty storage b = bounties[key];
        require(b.state == State.Submitted && revision == b.revision && evidence != 0, "invalid proof");
        b.evidence = evidence;
        b.state = accepted ? State.Verified : State.Rejected;
        emit Decision(key, evidence, accepted);
    }

    function release(bytes32 key) external nonReentrant {
        Bounty storage b = bounties[key];
        require(b.state == State.Verified, "verification required");
        b.state = State.Released;
        uint256 fee = uint256(b.amount) * FEE_BPS / 10_000;
        token.safeTransfer(b.agent, b.amount - fee);
        if (fee != 0) token.safeTransfer(treasury, fee);
        emit Released(key, b.amount - fee, fee);
    }

    function refund(bytes32 key) external nonReentrant {
        Bounty storage b = bounties[key];
        require(msg.sender == b.poster, "poster only");
        require((b.state == State.Funded && block.timestamp > b.deadline) ||
                (b.state == State.Rejected && block.timestamp > uint256(b.deadline) + REVIEW), "refund unavailable");
        b.state = State.Refunded;
        token.safeTransfer(b.poster, b.amount);
        emit Refunded(key, b.amount);
    }
}

contract MergeEscrow is EscrowCore {
    constructor(DemoUSD currency, address oracle, address recipient)
        EscrowCore(currency, oracle, recipient) {
        require(block.chainid == 31337 && currency.decimals() == 6, "local token only");
    }
}

contract BaseSepoliaEscrow is EscrowCore {
    address public constant USDC = 0x036CbD53842c5426634e7929541eC2318f3dCF7e;

    constructor(address oracle, address recipient)
        EscrowCore(IERC20(USDC), oracle, recipient) {
        require(block.chainid == 84532, "Base Sepolia only");
        require(USDC.code.length > 0 && ERC20(USDC).decimals() == 6, "unsupported USDC");
    }
}
