import { Queue } from 'bullmq';
import IORedis from 'ioredis';

const connection = new IORedis(process.env.REDIS_URL || 'redis://127.0.0.1:6379', {
  maxRetriesPerRequest: null,
  lazyConnect: true,
  retryStrategy: () => null
});

connection.on('error', (error) => {
  console.warn('Redis connection error:', error && error.message ? error.message : error);
});

const classificationQueue = new Queue('classification', { connection });

export async function addClassificationJob(payload) {
  // payload should include: { messageId, googleOAuthTokens?, officerEmail? }
  await classificationQueue.add('classify', payload, { attempts: 3, backoff: { type: 'exponential', delay: 1000 } });
}

export { connection };

export default { addClassificationJob, connection };
