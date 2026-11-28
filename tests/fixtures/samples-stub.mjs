// Stand-in for src/lib/samples.ts so model.ts can be imported under plain Node.
export const sampleSlideFields = (i) => ({
  name: 'Slide ' + (i + 1), eyebrow: 'Eyebrow ' + (i + 1), title: 'Title ' + (i + 1), body: 'Body ' + (i + 1),
  image: '', color: '#2a3640', accent: '#69daba',
});
