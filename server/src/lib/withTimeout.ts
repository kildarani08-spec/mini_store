// Rejects if the promise takes longer than "ms" milliseconds
export function withTimeout(promise: Promise<any>, ms: number, label: string) {
  return new Promise(function (resolve, reject) {
    const timer = setTimeout(function () {
      reject(new Error(label + " timed out after " + ms + "ms"));
    }, ms);

    promise.then(
      function (value) {
        clearTimeout(timer);
        resolve(value);
      },
      function (error) {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}