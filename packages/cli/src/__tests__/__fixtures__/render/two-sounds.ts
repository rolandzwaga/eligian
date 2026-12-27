/** The operations of two-sounds.eligian: a second sound that plays and stops. */
interface Sound {
  selector: string;
  volume?: number;
}

const sound = ({ selector }: Sound) => document.querySelector<HTMLAudioElement>(selector)!;

export const operations = {
  playSound: (data: Sound) => {
    sound(data).volume = data.volume ?? 1;
    void sound(data).play();
    return data;
  },
  pauseSound: (data: Sound) => {
    sound(data).pause();
    return data;
  },
};
