import { File, FileText, ImageIcon, FileVideo, FileAudio, FileArchive, FileCode, LucideProps } from 'lucide-react';

interface FileIconProps extends LucideProps {
  fileType: string;
}

const FileIcon = ({ fileType, ...props }: FileIconProps) => {
  if (fileType.startsWith('image/')) {
    return <ImageIcon {...props} />;
  }
  if (fileType.startsWith('video/')) {
    return <FileVideo {...props} />;
  }
  if (fileType.startsWith('audio/')) {
    return <FileAudio {...props} />;
  }
  if (fileType.startsWith('text/')) {
    return <FileText {...props} />;
  }
  switch (fileType) {
    case 'application/pdf':
      return <FileText {...props} />;
    case 'application/zip':
    case 'application/x-rar-compressed':
    case 'application/x-7z-compressed':
      return <FileArchive {...props} />;
    case 'application/javascript':
    case 'application/json':
    case 'text/html':
    case 'text/css':
      return <FileCode {...props} />;
    default:
      return <File {...props} />;
  }
};

export default FileIcon;
