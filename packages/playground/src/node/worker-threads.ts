/** `node:worker_threads`: Langium's module for Node names it, and the server never starts one */
export class Worker {
  constructor() {
    throw new Error('The playground has no worker threads');
  }
}
