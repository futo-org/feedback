import { z } from 'zod';

export const init = () => {
  z.config({ jitless: true });
};
