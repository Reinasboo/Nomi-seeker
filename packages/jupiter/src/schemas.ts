import { z } from 'zod'

const amount = z.string().regex(/^\d+$/)

export const JupInstruction = z.object({
  programId: z.string(),
  accounts: z.array(z.object({ pubkey: z.string(), isSigner: z.boolean(), isWritable: z.boolean() })),
  data: z.string(), // base64
})
export type JupInstruction = z.infer<typeof JupInstruction>

const RoutePlan = z.array(
  z.object({
    percent: z.number().nullable().optional(),
    bps: z.number().nullable().optional(),
    swapInfo: z.object({
      ammKey: z.string(),
      label: z.string().nullable().optional(),
      inputMint: z.string(),
      outputMint: z.string(),
      inAmount: amount,
      outAmount: amount,
    }),
  }),
)

export const BuildResponse = z.object({
  inputMint: z.string(),
  outputMint: z.string(),
  inAmount: amount,
  outAmount: amount,
  otherAmountThreshold: amount,
  swapMode: z.string(),
  slippageBps: z.number().int(),
  priceImpactPct: z.union([z.string(), z.number()]).nullable().optional(),
  routePlan: RoutePlan,
  computeBudgetInstructions: z.array(JupInstruction).default([]),
  setupInstructions: z.array(JupInstruction).default([]),
  swapInstruction: JupInstruction,
  cleanupInstruction: JupInstruction.nullable().optional(),
  otherInstructions: z.array(JupInstruction).default([]),
  tipInstruction: JupInstruction.nullable().optional(),
  addressesByLookupTableAddress: z.record(z.string(), z.array(z.string())).nullable().default({}),
  blockhashWithMetadata: z
    .object({ blockhash: z.array(z.number().int().min(0).max(255)), lastValidBlockHeight: z.number() })
    .nullable()
    .optional(),
  transactionVersion: z.union([z.number(), z.string()]).optional(),
})
export type BuildResponse = z.infer<typeof BuildResponse>

export const OrderResponse = z.object({
  inputMint: z.string(),
  outputMint: z.string(),
  inAmount: amount,
  outAmount: amount,
  otherAmountThreshold: amount,
  slippageBps: z.number(),
  priceImpact: z.number().nullable().optional(),
  priceImpactPct: z.union([z.string(), z.number()]).nullable().optional(),
  routePlan: RoutePlan,
  router: z.string().nullable().optional(),
  swapType: z.string().nullable().optional(),
  feeBps: z.number().nullable().optional(),
  transaction: z.string().nullable().optional(),
  requestId: z.string().nullable().optional(),
  lastValidBlockHeight: z.union([z.string(), z.number()]).nullable().optional(),
  errorCode: z.number().nullable().optional(),
  errorMessage: z.string().nullable().optional(),
})
export type OrderResponse = z.infer<typeof OrderResponse>

export const ExecuteResponse = z.object({
  status: z.enum(['Success', 'Failed']),
  signature: z.string().optional(),
  slot: z.union([z.string(), z.number()]).optional(),
  error: z.string().optional(),
  code: z.number(),
  totalInputAmount: z.string().optional(),
  totalOutputAmount: z.string().optional(),
})
export type ExecuteResponse = z.infer<typeof ExecuteResponse>
