export const montageIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const montageStages = new Set(['queued', 'resolving', 'editing', 'exporting', 'ready', 'failed']);
