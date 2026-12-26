export {};

/**
 * Radio Lardiza (lardiza.cl): radio del sello que suena sincronizada para todos,
 * desde YouTube insertado o audio propio. El sitio deja los datos de la canción
 * en elementos ocultos y marca con `lzr-escuchando` la radio que está sonando con volumen.
 */

const RADIO = '.lz-radio.lzr-escuchando';

Connector.playerSelector = '.lz-radio';

Connector.trackSelector = `${RADIO} .lzr-ws-titulo`;

Connector.artistSelector = `${RADIO} .lzr-ws-artista`;

Connector.currentTimeSelector = `${RADIO} .lzr-ws-pos`;

Connector.durationSelector = `${RADIO} .lzr-ws-dur`;

Connector.trackArtSelector = `${RADIO} .lzr-tapa > img`;

Connector.getUniqueID = () => Util.getTextFromSelectors(`${RADIO} .lzr-ws-id`);

Connector.isPlaying = () => {
	const button = document.querySelector('.lzr-acc button');
	return button?.textContent?.includes('Dejar de escuchar') ?? false;
};
