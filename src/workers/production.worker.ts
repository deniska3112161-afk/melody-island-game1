interface WorkerMessage {
  type: 'residents';
  count: number;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerMessage>) => void) | null;
  postMessage: (message: { type: 'coins'; amount: number }) => void;
};

let residentCount = 0;

workerScope.onmessage = (event: MessageEvent<WorkerMessage>) => {
  if (event.data.type === 'residents') {
    residentCount = Math.max(0, Math.floor(event.data.count));
  }
};

setInterval(() => {
  if (residentCount > 0) {
    workerScope.postMessage({
      type: 'coins',
      amount: Math.min(12, residentCount)
    });
  }
}, 15000);