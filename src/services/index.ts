import { BackendDatabaseService } from "./backendDb";
import { BackendFileStorageService } from "./backendStorage";
import { DualModeAuthService } from "./authService";
import { HybridAIProcessingService } from "./aiService";
import type {
  IAIProcessingService,
  IAuthService,
  IDatabaseService,
  IStorageService,
} from "./interfaces";

/**
 * Central service registry backed by isolated Express server stores:
 * - Real Staff Mode -> /api/prod/* (persistent disk DB + server-confined uploads)
 * - Public Demo Mode -> /api/demo/* (isolated ephemeral sandbox per session)
 */
export const dbService: IDatabaseService = new BackendDatabaseService();
export const storageService: IStorageService = new BackendFileStorageService();
export const authService: IAuthService = new DualModeAuthService();
export const aiService: IAIProcessingService = new HybridAIProcessingService();
