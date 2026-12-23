import { startScaleWorker } from './scale-copy.ts';
import { persistPath } from './scale.ts';

await startScaleWorker(persistPath, 'src/index.ts');
