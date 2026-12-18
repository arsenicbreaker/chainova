// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.30;

import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// GitHub identity, PR ownership, merge and required CI are attested off-chain.
contract OpenBounty is ReentrancyGuard {
    using SafeERC20 for IERC20;
    enum State { Empty, Open, Proposed, Disputed, Decided, Paid, Refunded }
    struct Bounty {
        address poster;
        uint64 deadline;
        uint128 amount;
        uint64 until;
        uint64 winner;
        State state;
        bytes32 terms;
        bytes32 proof;
    }
    struct Entry { address solver; uint64 author; bytes20 head; }
    IERC20 public immutable token;
    address public immutable verifier;
    address public immutable treasury;
    address public immutable arbiter;
    uint256 public constant FEE_BPS = 200;
    mapping(bytes32 => Bounty) public bounties;
    mapping(bytes32 => mapping(uint64 => Entry)) public entries;
    mapping(bytes32 => mapping(uint64 => address)) public identities;

    event Opened(bytes32 indexed key, address indexed poster, bytes32 terms, uint128 amount, uint64 deadline);
    event Entered(bytes32 indexed key, uint64 indexed pr, address indexed solver, uint64 author, bytes20 head);
    event Proposed(bytes32 indexed key, uint64 indexed pr, bytes32 proof, uint64 until);
    event Challenged(bytes32 indexed key, address indexed challenger, bytes32 reason);
    event Resolved(bytes32 indexed key, uint64 indexed pr, bytes32 proof);
    event Paid(bytes32 indexed key, uint64 indexed pr, address indexed solver, uint256 net, uint256 fee);
    event Refunded(bytes32 indexed key, uint256 amount);

    constructor(IERC20 currency, address oracle, address fees, address judge) {
        require(block.chainid == 31337 || (block.chainid == 84532 &&
            address(currency) == 0x036CbD53842c5426634e7929541eC2318f3dCF7e), "network");
        require(address(currency).code.length > 0 && oracle != address(0) && fees != address(0)
            && judge != address(0) && judge != oracle && judge != fees, "roles");
        token = currency;
        verifier = oracle;
        treasury = fees;
        arbiter = judge;
    }

    // terms commits to the repository, issue, target branch and CI policy.
    function open(bytes32 terms, uint128 amount, uint64 deadline) external nonReentrant returns(bytes32 key) {
        require(terms != 0 && amount > 0 && deadline > block.timestamp && msg.sender != arbiter, "terms");
        key = keccak256(abi.encode(msg.sender, terms, amount, deadline));
        require(bounties[key].state == State.Empty, "duplicate");
        bounties[key] = Bounty(msg.sender, deadline, amount, 0, 0, State.Open, terms, 0);
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit Opened(key, msg.sender, terms, amount, deadline);
    }

    function enter(bytes32 key, uint64 pr, uint64 author, address solver, bytes20 head) external {
        Bounty storage b = bounties[key];
        require(msg.sender == verifier && b.state == State.Open && block.timestamp <= b.deadline, "closed");
        require(pr != 0 && author != 0 && head != 0 && solver != address(0)
            && solver != address(this) && solver != arbiter, "entry");
        address owner = identities[key][author];
        require(owner == address(0) || owner == solver, "wallet changed");
        Entry storage prev = entries[key][pr];
        require(prev.author == 0 || (prev.author == author && prev.head != head), "duplicate or wrong author");
        identities[key][author] = solver;
        entries[key][pr] = Entry(solver, author, head);
        emit Entered(key, pr, solver, author, head);
    }

    function propose(bytes32 key, uint64 pr, bytes20 head, bytes32 proof) external {
        Bounty storage b = bounties[key];
        require(msg.sender == verifier && b.state == State.Open && block.timestamp <= uint256(b.deadline)+1 days, "closed");
        require(head != 0 && entries[key][pr].head == head && proof != 0, "proof");
        b.winner = pr;
        b.proof = proof;
        b.state = State.Proposed;
        b.until = uint64(block.timestamp + 1 days);
        emit Proposed(key, pr, proof, b.until);
    }

    function dispute(bytes32 key, uint64 pr, bytes32 reason) external {
        Bounty storage b = bounties[key];
        require((b.state == State.Proposed && block.timestamp < b.until) ||
            (b.state == State.Open && block.timestamp > b.deadline && block.timestamp <= uint256(b.deadline)+1 days), "window");
        require(reason != 0 && (msg.sender == b.poster || entries[key][pr].solver == msg.sender), "challenger");
        b.state = State.Disputed;
        b.until = uint64(block.timestamp + 7 days);
        emit Challenged(key, msg.sender, reason);
    }

    // PR 0 is an explicit cancellation. Any replacement must be a registered entry.
    function resolve(bytes32 key, uint64 pr, bytes32 proof) external {
        Bounty storage b = bounties[key];
        require(msg.sender == arbiter && b.state == State.Disputed && block.timestamp < b.until, "arbiter");
        require(proof != 0 && (pr == 0 || entries[key][pr].solver != address(0)), "proof");
        b.state = State.Decided;
        b.winner = pr;
        b.proof = proof;
        emit Resolved(key, pr, proof);
    }

    function settle(bytes32 key) external nonReentrant {
        Bounty storage b = bounties[key];
        bool refund = (b.state == State.Open && block.timestamp > uint256(b.deadline)+1 days) ||
            (b.state == State.Disputed && block.timestamp >= b.until) ||
            (b.state == State.Decided && b.winner == 0);
        if (refund) {
            b.state = State.Refunded;
            b.winner = 0;
            token.safeTransfer(b.poster, b.amount);
            emit Refunded(key, b.amount);
            return;
        }
        require(b.state == State.Decided || (b.state == State.Proposed && block.timestamp >= b.until), "pending");
        b.state = State.Paid;
        address solver = entries[key][b.winner].solver;
        uint256 fee = uint256(b.amount) * FEE_BPS / 10000;
        token.safeTransfer(solver, b.amount-fee);
        if (fee != 0) token.safeTransfer(treasury, fee);
        emit Paid(key, b.winner, solver, b.amount-fee, fee);
    }
}
