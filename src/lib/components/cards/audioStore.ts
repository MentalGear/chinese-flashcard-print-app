import { writable } from 'svelte/store';

export type AudioSource = 'webspeech' | 'audio-cmn';

export const audioSource = writable<AudioSource>('audio-cmn');
