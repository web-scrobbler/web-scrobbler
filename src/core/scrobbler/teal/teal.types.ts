export interface TealSession {
	/** Handle or DID the session was created for */
	identifier: string;
	did: string;
	handle: string;
	pds: string;
	accessJwt: string;
}

export interface TealDidDocument {
	service?: { id: string; serviceEndpoint: string }[];
}

export interface TealTrackMetadata {
	trackName: string;
	artists: { artistName: string }[];
	playedTime: string;
	submissionClientAgent: string;

	releaseName?: string;
	duration?: number;
	originUri?: string;
	musicServiceUri?: string;
}
