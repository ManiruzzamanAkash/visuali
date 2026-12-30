/** Where Visuali is published, with a slash at the end. Empty while it is not online. */
export const SITE = 'https://maniruzzamanakash.github.io/visuali/';

/** The copy started with npm start, which can also reach the singing service. Links to it open on this computer only. */
export const isLocal = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
