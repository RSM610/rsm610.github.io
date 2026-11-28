// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title Proof-of-Pulse — tracked, sensor-insured shipments with instant parametric payouts
/// @notice A liquidity pool underwrites shipments. A registered device (the "oracle") logs
///         tracking scans (with GPS) and impact readings on-chain. If an impact breaches the
///         policy threshold, the payout goes to the beneficiary instantly — no claim form.
contract ProofOfPulse {
    enum Status { None, Active, PaidOut, Delivered }        // insurance state
    enum Stage { Created, PickedUp, InTransit, OutForDelivery, Delivered } // tracking state

    struct Policy {
        address payable beneficiary; // the customer who gets refunded
        address insurer;             // the seller who paid the premium
        uint256 payout;
        uint256 premium;
        uint32 thresholdMilliG;      // 2500 = 2.5 g
        uint32 peakMilliG;
        uint32 impacts;              // number of impact reports
        uint32 scans;                // number of tracking scans
        uint64 createdAt;
        Status status;
        Stage stage;
        string label;
        string origin;
        string destination;
    }

    uint256 public constant PREMIUM_BPS = 500; // premium >= 5% of payout

    address public owner;
    address public oracle;
    uint256 public reserved;            // payouts promised to active policies
    uint256 public totalPaidOut;
    uint256 public immutable deployBlock; // lets dashboards scan logs from here
    Policy[] internal policies;

    event OracleChanged(address indexed oracle);
    event PoolFunded(address indexed from, uint256 amount);
    event PolicyCreated(uint256 indexed id, address indexed beneficiary, uint256 payout, uint32 thresholdMilliG, string label, string origin, string destination);
    event Checkpoint(uint256 indexed id, Stage stage, string place, int32 latE5, int32 lonE5);
    event Impact(uint256 indexed id, uint32 milliG, bool breached);
    event PaidOut(uint256 indexed id, address indexed beneficiary, uint256 amount, uint32 milliG);
    event Delivered(uint256 indexed id, bool safe);

    modifier onlyOwner() { require(msg.sender == owner, "not owner"); _; }
    modifier onlyOracle() { require(msg.sender == oracle, "not oracle"); _; }

    constructor(address _oracle) payable {
        owner = msg.sender;
        oracle = _oracle;
        deployBlock = block.number;
        emit OracleChanged(_oracle);
        if (msg.value > 0) emit PoolFunded(msg.sender, msg.value);
    }

    // ---------- liquidity ----------

    receive() external payable { emit PoolFunded(msg.sender, msg.value); }
    function fund() external payable { emit PoolFunded(msg.sender, msg.value); }
    function freeLiquidity() public view returns (uint256) { return address(this).balance - reserved; }

    // ---------- shipments ----------

    function createPolicy(
        address payable beneficiary,
        uint256 payout,
        uint32 thresholdMilliG,
        string calldata label,
        string calldata origin,
        string calldata destination
    ) external payable returns (uint256 id) {
        require(beneficiary != address(0), "no beneficiary");
        require(payout > 0, "no payout");
        require(thresholdMilliG >= 1200, "threshold too low");
        require(msg.value * 10000 >= payout * PREMIUM_BPS, "premium too low");
        require(freeLiquidity() >= payout, "pool too small");
        require(bytes(label).length <= 80 && bytes(origin).length <= 40 && bytes(destination).length <= 40, "text too long");

        reserved += payout;
        id = policies.length;
        Policy storage p = policies.push();
        p.beneficiary = beneficiary;
        p.insurer = msg.sender;
        p.payout = payout;
        p.premium = msg.value;
        p.thresholdMilliG = thresholdMilliG;
        p.createdAt = uint64(block.timestamp);
        p.status = Status.Active;
        p.label = label;
        p.origin = origin;
        p.destination = destination;
        emit PolicyCreated(id, beneficiary, payout, thresholdMilliG, label, origin, destination);
    }

    /// @notice Signed tracking scan (pickup, hub, out for delivery) with GPS (degrees * 1e5).
    function logCheckpoint(uint256 id, Stage stage, string calldata place, int32 latE5, int32 lonE5) external onlyOracle {
        Policy storage p = _get(id);
        require(p.stage != Stage.Delivered, "already delivered");
        require(stage != Stage.Created && stage != Stage.Delivered, "bad stage");
        require(bytes(place).length <= 60, "text too long");
        p.stage = stage;
        p.scans++;
        emit Checkpoint(id, stage, place, latE5, lonE5);
    }

    /// @notice Signed sensor reading. Pays out automatically if the threshold is breached.
    function reportImpact(uint256 id, uint32 milliG) external onlyOracle {
        Policy storage p = _get(id);
        require(p.status == Status.Active, "not active");
        if (milliG > p.peakMilliG) p.peakMilliG = milliG;
        p.impacts++;
        bool breached = milliG >= p.thresholdMilliG;
        emit Impact(id, milliG, breached);

        if (breached) {
            p.status = Status.PaidOut;   // effects before interaction
            reserved -= p.payout;
            totalPaidOut += p.payout;
            (bool ok, ) = p.beneficiary.call{value: p.payout}("");
            require(ok, "payout failed");
            emit PaidOut(id, p.beneficiary, p.payout, milliG);
        }
    }

    /// @notice Final scan at the door. Releases reserved liquidity if no claim occurred.
    function markDelivered(uint256 id, string calldata place, int32 latE5, int32 lonE5) external {
        require(msg.sender == oracle || msg.sender == owner, "not allowed");
        Policy storage p = _get(id);
        require(p.stage != Stage.Delivered, "already delivered");
        require(bytes(place).length <= 60, "text too long");
        p.stage = Stage.Delivered;
        p.scans++;
        bool safe = p.status == Status.Active;
        if (safe) {
            p.status = Status.Delivered;
            reserved -= p.payout;
        }
        emit Checkpoint(id, Stage.Delivered, place, latE5, lonE5);
        emit Delivered(id, safe);
    }

    // ---------- views ----------

    function policyCount() external view returns (uint256) { return policies.length; }
    function getPolicy(uint256 id) external view returns (Policy memory) { return policies[_check(id)]; }

    function _check(uint256 id) internal view returns (uint256) { require(id < policies.length, "no policy"); return id; }
    function _get(uint256 id) internal view returns (Policy storage) { return policies[_check(id)]; }

    // ---------- admin ----------

    function setOracle(address _oracle) external onlyOwner { oracle = _oracle; emit OracleChanged(_oracle); }

    function withdraw(uint256 amount) external onlyOwner {
        require(amount <= freeLiquidity(), "funds reserved");
        (bool ok, ) = payable(owner).call{value: amount}("");
        require(ok, "withdraw failed");
    }
}
