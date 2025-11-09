import { Timestamp } from 'firebase/firestore';

export type ManagedFile = {
  id: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  uploadDate: Timestamp;
  storageLocation: string;
  aiCategories: string[];
  path: string; // The path of the folder it belongs to, e.g., "/" or "/work/project-a/"
};

export type Folder = {
  id: string;
  name: string;
  path: string; // The full path of the folder, e.g., "/work/project-a/"
  createdAt: Timestamp;
};

export type ContactMessage = {
    id: string;
    name: string;
    email: string;
    message: string;
    submittedAt: Timestamp;
    attachmentUrl?: string;
    attachmentFileName?: string;
};
