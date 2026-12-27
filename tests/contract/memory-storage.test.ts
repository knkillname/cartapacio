import { runStorageContract } from './storage-contract.js';
import { MemoryStorageAdapter } from '../helpers/memory-storage.js';

runStorageContract('in-memory reference', () => new MemoryStorageAdapter());
