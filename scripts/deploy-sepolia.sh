#!/usr/bin/env bash
set -euo pipefail

# Deploys all 5 VELES smart contracts to Ethereum Sepolia via Foundry, verifies
# them on Etherscan (unless --no-verify), writes deployments/sepolia.json, and
# prints a copy-pasteable .env snippet.

DRY_RUN=false
NO_VERIFY=false

usage() {
  cat <<'EOF'
Usage: scripts/deploy-sepolia.sh [options]

Options:
  --dry-run     Simulate deployment via `forge script` without broadcasting or verifying.
  --no-verify   Broadcast deployment without Etherscan verification (ETHERSCAN_API_KEY not required).
  -h, --help    Show this help message.

Required environment variables (read from shell or .env):
  SEPOLIA_RPC_URL
  DEPLOYER_PRIVATE_KEY
  MATCHER_ADDRESS
  ISSUER_PUBLIC_KEY_AX, ISSUER_PUBLIC_KEY_AY
  REGISTRY_PUBLIC_KEY_AX, REGISTRY_PUBLIC_KEY_AY
  ETHERSCAN_API_KEY (required unless --no-verify or --dry-run)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --no-verify)
      NO_VERIFY=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

# Load .env without overwriting variables already exported by the caller.
if [[ -f ".env" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
    if [[ "$line" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
      key="${BASH_REMATCH[1]}"
      val="${BASH_REMATCH[2]}"
      if [[ "$val" =~ ^\"(.*)\"$ ]]; then
        val="${BASH_REMATCH[1]}"
      elif [[ "$val" =~ ^\'(.*)\'$ ]]; then
        val="${BASH_REMATCH[1]}"
      fi
      if [[ -z "${!key+x}" ]]; then
        export "$key=$val"
      fi
    fi
  done < ".env"
fi

export PATH="$HOME/.foundry/bin:$PATH"

for bin in forge cast node; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "Error: required binary '$bin' was not found in PATH." >&2
    exit 1
  fi
done

REQUIRED_VARS=(
  SEPOLIA_RPC_URL
  DEPLOYER_PRIVATE_KEY
  MATCHER_ADDRESS
  ISSUER_PUBLIC_KEY_AX
  ISSUER_PUBLIC_KEY_AY
  REGISTRY_PUBLIC_KEY_AX
  REGISTRY_PUBLIC_KEY_AY
)

if [[ "$DRY_RUN" == "false" && "$NO_VERIFY" == "false" ]]; then
  REQUIRED_VARS+=(ETHERSCAN_API_KEY)
fi

MISSING_VARS=()
for var in "${REQUIRED_VARS[@]}"; do
  if [[ -z "${!var:-}" ]]; then
    MISSING_VARS+=("$var")
  fi
done

if [[ ${#MISSING_VARS[@]} -gt 0 ]]; then
  echo "Error: missing required environment variable(s):" >&2
  for var in "${MISSING_VARS[@]}"; do
    echo "  - $var" >&2
  done
  echo "Hint: run 'pnpm keys:eddsa' (or 'pnpm keys:eddsa --from-env') to generate/derive EdDSA public keys." >&2
  exit 1
fi

DEPLOYER_ADDRESS="$(cast wallet address --private-key "$DEPLOYER_PRIVATE_KEY")"
BALANCE_WEI="$(cast balance "$DEPLOYER_ADDRESS" --rpc-url "$SEPOLIA_RPC_URL")"
BALANCE_ETH="$(cast from-wei "$BALANCE_WEI")"

echo "Sepolia deployer: $DEPLOYER_ADDRESS"
echo "Sepolia balance:  $BALANCE_ETH ETH ($BALANCE_WEI wei)"

if [[ "$BALANCE_WEI" == "0" ]]; then
  if [[ "$DRY_RUN" == "true" ]]; then
    echo "Warning: deployer balance is 0 ETH on Sepolia (continuing because --dry-run was set)." >&2
  else
    echo "Error: deployer $DEPLOYER_ADDRESS has 0 Sepolia ETH. Fund it before broadcasting." >&2
    exit 1
  fi
fi

FORGE_ARGS=(
  script
  script/Deploy.s.sol:DeployScript
  --rpc-url sepolia
  --private-key "$DEPLOYER_PRIVATE_KEY"
)

FORGE_DISPLAY=(
  script
  script/Deploy.s.sol:DeployScript
  --rpc-url sepolia
)

if [[ "$DRY_RUN" == "false" ]]; then
  FORGE_ARGS+=(--broadcast)
  FORGE_DISPLAY+=(--broadcast)
  if [[ "$NO_VERIFY" == "false" ]]; then
    FORGE_ARGS+=(--verify)
    FORGE_DISPLAY+=(--verify)
  fi
fi

echo "Running (in contracts/): forge ${FORGE_DISPLAY[*]}"
# Run from contracts/ so Etherscan verification resolves source paths against the Foundry root.
(cd contracts && forge "${FORGE_ARGS[@]}")

if [[ "$DRY_RUN" == "true" ]]; then
  echo ""
  echo "Dry-run completed. No transactions were broadcast and deployments/sepolia.json was not written."
  exit 0
fi

BROADCAST_FILE="contracts/broadcast/Deploy.s.sol/11155111/run-latest.json"
if [[ ! -f "$BROADCAST_FILE" ]]; then
  echo "Error: expected Foundry broadcast file not found at $BROADCAST_FILE" >&2
  exit 1
fi

echo ""
node scripts/write-deployment-manifest.ts "$BROADCAST_FILE" "deployments/sepolia.json" 11155111 sepolia
