const readPreference = () => {
  try {
    return JSON.parse(localStorage.getItem('immich-ui-theme'));
  } catch {
    return null;
  }
};

const preference = readPreference();
if (preference === 'light' || (preference !== 'dark' && !matchMedia('(prefers-color-scheme: dark)').matches)) {
  document.documentElement.classList.remove('dark');
  document.documentElement.classList.add('light');
}
