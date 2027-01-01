interface TrackData {
  kind: 'click' | 'view';
}

export const operations = {
  track(operationData: TrackData) {
    return { ...operationData, sent: true };
  },
};
