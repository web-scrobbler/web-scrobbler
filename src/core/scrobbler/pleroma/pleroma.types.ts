export interface PleromaTrackMetadata {
	artist: string;
	title: string;
	length?: number | null;
	external_link?: string;

	key?: string;
	album?: string;
	albumartists?: string[];
}

export interface PleromaUser {
	id: string;
	fqn: string;
}
