import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().default(8080),
  PROVIDER: z.enum(['simulator', 'openf1']).default('simulator'),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost'),
  REPLAY_MINUTES: z.coerce.number().default(10),
  LOG_LEVEL: z.string().default('info'),
  SIM_SEED: z.string().default('f1-live-tracker'),
});

export type Env = z.infer<typeof envSchema>;

export const env = envSchema.parse(process.env);
export const corsOrigins = env.CORS_ORIGINS.split(',').map((v) => v.trim());
