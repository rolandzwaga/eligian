let timer: ReturnType<typeof setInterval> | undefined;
let count = 0;

export const operations = {
  startClock<T>(data: T): T {
    clearInterval(timer);
    timer = setInterval(() => {
      const clock = document.getElementById('clock');
      if (clock) clock.textContent = String(++count);
    }, 5);
    return data;
  },
  stopClock<T>(data: T): T {
    clearInterval(timer);
    return data;
  },
};
