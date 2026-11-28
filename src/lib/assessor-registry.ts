import { isAddress } from "viem";

/** Browser-side AssessorRegistry address (`NEXT_PUBLIC_ASSESSOR_REGISTRY_ADDRESS`). */
export function getConfiguredAssessorRegistryAddress(): `0x${string}` | null {
  const value = process.env.NEXT_PUBLIC_ASSESSOR_REGISTRY_ADDRESS?.trim();
  return value && isAddress(value) ? value : null;
}

/** Subset of the compiled AssessorRegistry ABI used by the app (checked by test/assessor-registry-abi.test.ts). */
export const assessorRegistryAbi = [
  {
    "type": "function",
    "name": "SUPER_ADMIN",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "JOB_MARKET",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "PROOF_MAX_AGE",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "hasRole",
    "inputs": [
      {
        "name": "role",
        "type": "bytes32"
      },
      {
        "name": "account",
        "type": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "issuerAx",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "issuerAy",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "usedNullifiers",
    "inputs": [
      {
        "name": "nullifier",
        "type": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getAssessor",
    "inputs": [
      {
        "name": "assessor",
        "type": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "components": [
          {
            "name": "name",
            "type": "uint256"
          },
          {
            "name": "categories",
            "type": "uint256"
          },
          {
            "name": "expiry",
            "type": "uint256"
          },
          {
            "name": "active",
            "type": "bool"
          },
          {
            "name": "completedJobs",
            "type": "uint32"
          },
          {
            "name": "disputedJobs",
            "type": "uint32"
          },
          {
            "name": "missedJobs",
            "type": "uint32"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "isEligible",
    "inputs": [
      {
        "name": "assessor",
        "type": "address"
      },
      {
        "name": "category",
        "type": "uint8"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "register",
    "inputs": [
      {
        "name": "proof",
        "type": "tuple",
        "components": [
          {
            "name": "nullifier",
            "type": "uint256"
          },
          {
            "name": "name",
            "type": "uint256"
          },
          {
            "name": "categories",
            "type": "uint256"
          },
          {
            "name": "expiry",
            "type": "uint256"
          },
          {
            "name": "timestamp",
            "type": "uint256"
          },
          {
            "name": "a",
            "type": "uint256[2]"
          },
          {
            "name": "b",
            "type": "uint256[2][2]"
          },
          {
            "name": "c",
            "type": "uint256[2]"
          }
        ]
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "revokeAssessor",
    "inputs": [
      {
        "name": "assessor",
        "type": "address"
      },
      {
        "name": "reason",
        "type": "string"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "setIssuerPublicKey",
    "inputs": [
      {
        "name": "issuerAx_",
        "type": "uint256"
      },
      {
        "name": "issuerAy_",
        "type": "uint256"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "event",
    "name": "AssessorRegistered",
    "inputs": [
      {
        "name": "assessor",
        "type": "address",
        "indexed": true
      },
      {
        "name": "name",
        "type": "uint256",
        "indexed": false
      },
      {
        "name": "categories",
        "type": "uint256",
        "indexed": false
      },
      {
        "name": "expiry",
        "type": "uint256",
        "indexed": false
      },
      {
        "name": "nullifier",
        "type": "uint256",
        "indexed": false
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "AssessorRevoked",
    "inputs": [
      {
        "name": "assessor",
        "type": "address",
        "indexed": true
      },
      {
        "name": "reason",
        "type": "string",
        "indexed": false
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "IssuerPublicKeyRotated",
    "inputs": [
      {
        "name": "issuerAx",
        "type": "uint256",
        "indexed": false
      },
      {
        "name": "issuerAy",
        "type": "uint256",
        "indexed": false
      }
    ],
    "anonymous": false
  },
] as const;
