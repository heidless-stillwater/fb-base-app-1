
"use client";

import React, { useState, useRef, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { 
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { MoreVertical, Search, Upload, Download, Trash2, File as FileIconLogo, Loader2, LogOut, Folder as FolderIcon, File as FileIcon, FolderPlus, Move, LayoutGrid, List, ChevronDown, Check, Eye, MessageSquare } from "lucide-react";
import { format } from "date-fns";
import { formatBytes, fileToDataUri, cn } from '@/lib/utils';
import type { ManagedFile, Folder } from '@/lib/types';
import FileIconComponent from './file-icon';
import { getAiCategories } from '@/app/actions';
import { useToast } from '@/hooks/use-toast';
import { useAuth, useUser, useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, doc, query, where, Timestamp, or } from 'firebase/firestore';
import { getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";
import { setDocumentNonBlocking, deleteDocumentNonBlocking, updateDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import { ThemeToggle } from './theme-toggle';

type ProcessingFile = {
  progress: number;
  fileName: string;
};

type ThumbnailSize = 'small' | 'medium' | 'large';

export default function FilewiseClientPage() {
  const { user } = useUser();
  const firestore = useFirestore();
  const auth = useAuth();

  const [currentPath, setCurrentPath] = useState('/');
  const [view, setView] = useState<'list' | 'grid'>('grid');
  const [thumbnailSize, setThumbnailSize] = useState<ThumbnailSize>('small');
  
  const filesCollectionRef = useMemoFirebase(() => user ? collection(firestore, `users/${user.uid}/files`) : null, [user, firestore]);
  const foldersCollectionRef = useMemoFirebase(() => user ? collection(firestore, `users/${user.uid}/folders`) : null, [user, firestore]);

  const filesQuery = useMemoFirebase(() => {
    if (!filesCollectionRef) return null;
    if (currentPath === '/') {
      return query(filesCollectionRef, or(where('path', '==', '/'), where('path', '==', null)));
    }
    return query(filesCollectionRef, where('path', '==', currentPath));
  }, [filesCollectionRef, currentPath]);

  const foldersQuery = useMemoFirebase(() => foldersCollectionRef ? query(foldersCollectionRef, where('path', '==', currentPath)) : null, [foldersCollectionRef, currentPath]);

  const { data: files, isLoading: isLoadingFiles } = useCollection<ManagedFile>(filesQuery);
  const { data: folders, isLoading: isLoadingFolders } = useCollection<Folder>(foldersQuery);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [fileToDelete, setFileToDelete] = useState<ManagedFile | null>(null);
  const [processingFiles, setProcessingFiles] = useState<Record<string, ProcessingFile>>({});
  const [isCreateFolderOpen, setCreateFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [fileToMove, setFileToMove] = useState<ManagedFile | null>(null);
  const { data: allFolders } = useCollection<Folder>(foldersCollectionRef);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  
  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = event.target.files;
    if (!selectedFiles || !user || !firestore) return;
  
    const storage = getStorage();
  
    for (const file of Array.from(selectedFiles)) {
      const tempId = `processing-${file.name}-${Date.now()}`;
      
      setProcessingFiles(prev => ({
        ...prev,
        [tempId]: { progress: 0, fileName: file.name },
      }));
      
      const fileId = `file-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      
      const storagePath = `users/${user.uid}/files${currentPath === '/' ? '' : currentPath}${file.name}`;
      
      const storageRef = ref(storage, storagePath);
      
      const uploadTask = uploadBytesResumable(storageRef, file);

      uploadTask.on('state_changed',
        (snapshot) => {
          const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
          setProcessingFiles(prev => ({
            ...prev,
            [tempId]: { ...prev[tempId], progress: progress },
          }));
        },
        (error) => {
          console.error("Error uploading file:", error);
          toast({
            variant: "destructive",
            title: "Upload Failed",
            description: `Could not upload ${file.name}. Please try again.`,
          });
          setProcessingFiles(prev => {
            const newProcessingFiles = { ...prev };
            delete newProcessingFiles[tempId];
            return newProcessingFiles;
          });
        },
        async () => {
          try {
            const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
            
            setProcessingFiles(prev => ({
                ...prev,
                [tempId]: { ...prev[tempId], progress: 100 },
              }));

            const dataUri = await fileToDataUri(file);
            const categories = await getAiCategories({ fileDataUri: dataUri, fileName: file.name });
      
            const fileMetadata: ManagedFile = {
              id: fileId,
              fileName: file.name,
              fileSize: file.size,
              fileType: file.type,
              uploadDate: Timestamp.now(),
              storageLocation: downloadURL,
              aiCategories: categories,
              path: currentPath,
            };

            if (filesCollectionRef) {
                const docRef = doc(firestore, filesCollectionRef.path, fileId);
                setDocumentNonBlocking(docRef, fileMetadata, { merge: false });
            }
      
            toast({
              title: "File Uploaded",
              description: `${file.name} has been successfully uploaded.`,
            });
          } catch (error) {
            console.error("Error finalizing file upload:", error);
            toast({
              variant: "destructive",
              title: "Upload Failed",
              description: `Could not process ${file.name} after upload.`,
            });
          } finally {
            setProcessingFiles(prev => {
              const newProcessingFiles = { ...prev };
              delete newProcessingFiles[tempId];
              return newProcessingFiles;
            });
          }
        }
      );
    }
  
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDeleteClick = (file: ManagedFile) => {
    setFileToDelete(file);
  };

  const handleConfirmDelete = async () => {
    if (!fileToDelete || !user || !firestore) return;
  
    const storage = getStorage();
    const filePath = fileToDelete.path === '/' ? fileToDelete.fileName : `${fileToDelete.path.slice(1)}${fileToDelete.fileName}`;
    const storagePath = `users/${user.uid}/files/${filePath}`;
    const storageRef = ref(storage, storagePath);
  
    try {
      await deleteObject(storageRef);
      const docRef = doc(firestore, `users/${user.uid}/files`, fileToDelete.id);
      deleteDocumentNonBlocking(docRef);
  
      toast({
        title: 'File Deleted',
        description: `${fileToDelete.fileName} has been successfully deleted.`,
      });
    } catch (error: any) {
      // If deletion fails, log the constructed path for debugging
      console.error(`Deletion failed for path: "${storagePath}"`, error);
      toast({
        variant: 'destructive',
        title: 'Deletion Failed',
        description: error.message || `Could not delete ${fileToDelete.fileName}. Please check the console for more details.`,
      });
    } finally {
      setFileToDelete(null);
    }
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim() || !user || !foldersCollectionRef) return;

    const folderId = `folder-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const newFolder: Folder = {
      id: folderId,
      name: newFolderName.trim(),
      path: currentPath,
      createdAt: Timestamp.now(),
    };

    const docRef = doc(foldersCollectionRef, folderId);
    setDocumentNonBlocking(docRef, newFolder, { merge: false });
    
    toast({
      title: "Folder Created",
      description: `Folder "${newFolder.name}" has been created.`,
    });
    
    setNewFolderName("");
    setCreateFolderOpen(false);
  };
  
  const handleMoveFile = (destinationPath: string) => {
    if (!fileToMove || !user || !firestore) return;

    const docRef = doc(firestore, `users/${user.uid}/files`, fileToMove.id);
    updateDocumentNonBlocking(docRef, { path: destinationPath });

    toast({
      title: "File Moved",
      description: `${fileToMove.fileName} moved successfully.`,
    });
    setFileToMove(null);
  };

  const breadcrumbParts = useMemo(() => {
    const parts = currentPath.split('/').filter(p => p);
    const crumbs = [{ name: 'Home', path: '/' }];
    let path = '/';
    for (const part of parts) {
      path += `${part}/`;
      crumbs.push({ name: part, path });
    }
    return crumbs;
  }, [currentPath]);

  const filteredItems = useMemo(() => {
    const allItems = [...(folders || []), ...(files || [])];
    if (!searchTerm) return allItems;

    return allItems.filter(item => {
        if ('fileName' in item) { // It's a ManagedFile
            return item.fileName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                   (item.aiCategories && item.aiCategories.some(cat => cat.toLowerCase().includes(searchTerm.toLowerCase())));
        }
        if ('name' in item) { // It's a Folder
            return item.name.toLowerCase().includes(searchTerm.toLowerCase());
        }
        return false;
    });
  }, [files, folders, searchTerm]);
  
  const handleSignOut = () => {
    if (auth) {
        auth.signOut();
    }
  };

  const handleDownloadClick = async (item: ManagedFile) => {
    try {
      const response = await fetch(item.storageLocation);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Download failed:", error);
      // Fallback to opening in new tab if direct download fails due to CORS or other issues
      window.open(item.storageLocation, '_blank');
      toast({
        variant: "destructive",
        title: "Download Initiated in New Tab",
        description: "Could not download file directly. It should open in a new tab for you to save.",
      });
    }
  };
  
  const isUploading = Object.keys(processingFiles).length > 0;
  const isLoading = isLoadingFiles || isLoadingFolders;

  const gridClasses = useMemo(() => {
    switch (thumbnailSize) {
      case 'small':
        return 'grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 2xl:grid-cols-12';
      case 'large':
        return 'grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5';
      case 'medium':
      default:
        return 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8';
    }
  }, [thumbnailSize]);


  const renderItemActions = (item: ManagedFile) => (
    <DropdownMenu>
        <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => e.stopPropagation()}>
                <MoreVertical className="h-4 w-4" />
            </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem asChild>
                <a href={item.storageLocation} className="flex items-center" target="_blank" rel="noopener noreferrer">
                    <Eye className="mr-2 h-4 w-4" />
                    Show
                </a>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleDownloadClick(item)}>
                <Download className="mr-2 h-4 w-4" />
                Download
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setFileToMove(item)}>
                <Move className="mr-2 h-4 w-4" />
                Move
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleDeleteClick(item)} className="text-destructive focus:text-destructive">
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
            </DropdownMenuItem>
        </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="flex flex-col min-h-screen">
      <main className="flex-1 p-4 md:p-8 space-y-6">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 self-start">
            <FileIconLogo className="w-8 h-8 text-primary" />
            <h1 className="text-3xl font-bold text-primary">imgTform-0</h1>
          </div>
          <div className="flex items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 md:flex-none md:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Search files..."
                className="pl-10"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
            </div>
             <Button onClick={() => setCreateFolderOpen(true)} variant="outline">
              <FolderPlus className="mr-2 h-4 w-4" />
              Create Folder
            </Button>
            <Button onClick={handleUploadClick} className="bg-accent hover:bg-accent/90 text-accent-foreground" disabled={isUploading}>
              {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              {isUploading ? 'Uploading...' : 'Upload'}
            </Button>
             <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon">
                  <MoreVertical className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link href="/contact" className="flex items-center">
                    <MessageSquare className="mr-2 h-4 w-4" />
                    Contact
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleSignOut} className="text-destructive focus:text-destructive">
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ThemeToggle />
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              className="hidden"
              multiple
            />
          </div>
        </div>
        
        <Card>
          <CardHeader>
             <div className="flex justify-between items-start">
                <div>
                    <Breadcrumb>
                        <BreadcrumbList>
                        {breadcrumbParts.map((part, index) => (
                            <React.Fragment key={part.path}>
                            <BreadcrumbItem>
                                <BreadcrumbLink asChild>
                                <button onClick={() => setCurrentPath(part.path)} className="font-medium disabled:text-foreground disabled:cursor-text" disabled={index === breadcrumbParts.length - 1}>
                                    {part.name}
                                </button>
                                </BreadcrumbLink>
                            </BreadcrumbItem>
                            {index < breadcrumbParts.length - 1 && <BreadcrumbSeparator />}
                            </React.Fragment>
                        ))}
                        </BreadcrumbList>
                    </Breadcrumb>
                    <CardTitle className="mt-2">My Files</CardTitle>
                    <CardDescription>Manage your uploaded files and folders here.</CardDescription>
                </div>
                <div className="flex items-center gap-1">
                    <Button variant={view === 'list' ? 'secondary' : 'ghost'} size="icon" onClick={() => setView('list')}>
                        <List className="h-5 w-5" />
                    </Button>
                    <Button variant={view === 'grid' ? 'secondary' : 'ghost'} size="icon" onClick={() => setView('grid')}>
                        <LayoutGrid className="h-5 w-5" />
                    </Button>
                    {view === 'grid' && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon">
                                    <ChevronDown className="h-5 w-5" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent>
                                <DropdownMenuLabel>Thumbnail Size</DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <DropdownMenuRadioGroup value={thumbnailSize} onValueChange={(value) => setThumbnailSize(value as ThumbnailSize)}>
                                    <DropdownMenuRadioItem value="small">Small</DropdownMenuRadioItem>
                                    <DropdownMenuRadioItem value="medium">Medium</DropdownMenuRadioItem>
                                    <DropdownMenuRadioItem value="large">Large</DropdownMenuRadioItem>
                                </DropdownMenuRadioGroup>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </div>
            </div>
          </CardHeader>
          <CardContent>
            {view === 'list' ? (
                <Table>
                <TableHeader>
                    <TableRow>
                    <TableHead className="w-[80px] hidden sm:table-cell">Preview</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead className="hidden lg:table-cell">Categories / Items</TableHead>
                    <TableHead className="hidden md:table-cell text-right">Date Added</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {Object.entries(processingFiles).map(([tempId, { progress, fileName }]) => (
                    <TableRow key={tempId} className="transition-all opacity-70">
                        <TableCell className="hidden sm:table-cell">
                        <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center overflow-hidden">
                            <Loader2 className="w-6 h-6 text-muted-foreground animate-spin" />
                        </div>
                        </TableCell>
                        <TableCell className="font-medium">
                        <div className="truncate">{fileName}</div>
                        <div className="text-sm text-muted-foreground">Uploading... {Math.round(progress)}%</div>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                        <div className="flex flex-wrap gap-1">
                            <Badge variant="outline">AI processing...</Badge>
                        </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-right text-muted-foreground">Now</TableCell>
                        <TableCell className="text-right">
                        <Button variant="ghost" size="icon" disabled>
                            <MoreVertical className="h-4 w-4" />
                        </Button>
                        </TableCell>
                    </TableRow>
                    ))}
                    {isLoading && !isUploading ? (
                    [...Array(3)].map((_, i) => (
                    <TableRow key={i}>
                        <TableCell className="hidden sm:table-cell">
                            <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center">
                            <Skeleton className="h-full w-full" />
                            </div>
                        </TableCell>
                        <TableCell>
                            <Skeleton className="h-5 w-3/4" />
                            <Skeleton className="h-4 w-1/4 mt-1" />
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                            <div className="flex flex-wrap gap-1">
                            <Skeleton className="h-5 w-16" />
                            <Skeleton className="h-5 w-20" />
                            </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-right"><Skeleton className="h-5 w-24 ml-auto" /></TableCell>
                        <TableCell className="text-right"><Skeleton className="h-8 w-8 ml-auto" /></TableCell>
                        </TableRow>
                    ))
                    ) : filteredItems.length > 0 ? (
                    filteredItems.map(item => 'fileName' in item ? (
                        <TableRow key={item.id} className="transition-all">
                        <TableCell className="hidden sm:table-cell">
                            <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center overflow-hidden">
                            {item.fileType.startsWith("image/") ? (
                                <Image
                                src={item.storageLocation}
                                alt={`Preview of ${item.fileName}`}
                                width={40}
                                height={40}
                                className="object-cover w-full h-full"
                                />
                            ) : (
                                <FileIconComponent fileType={item.fileType} className="w-6 h-6 text-muted-foreground" />
                            )}
                            </div>
                        </TableCell>
                        <TableCell className="font-medium">
                            <div className="truncate">{item.fileName}</div>
                            <div className="text-sm text-muted-foreground">{formatBytes(item.fileSize)}</div>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                            <div className="flex flex-wrap gap-1">
                            {item.aiCategories.map(cat => <Badge key={cat} variant="secondary">{cat}</Badge>)}
                            </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-right text-muted-foreground">{format(item.uploadDate.toDate(), 'PP')}</TableCell>
                        <TableCell className="text-right">
                            {renderItemActions(item)}
                        </TableCell>
                        </TableRow>
                    ) : (
                        <TableRow key={item.id} onDoubleClick={() => setCurrentPath(`${item.path}${item.name}/`)} className="cursor-pointer transition-all hover:bg-muted/50">
                            <TableCell className="hidden sm:table-cell">
                                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center">
                                    <FolderIcon className="w-6 h-6 text-muted-foreground" />
                                </div>
                            </TableCell>
                            <TableCell className="font-medium">
                                {item.name}
                            </TableCell>
                            <TableCell className="hidden lg:table-cell text-muted-foreground">
                                -
                            </TableCell>
                            <TableCell className="hidden md:table-cell text-right text-muted-foreground">
                                {format(item.createdAt.toDate(), 'PP')}
                            </TableCell>
                            <TableCell className="text-right">
                            <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); /* TODO: Implement folder actions dropdown */}}>
                                <MoreVertical className="h-4 w-4" />
                                </Button>
                            </TableCell>
                        </TableRow>
                    ))
                    ) : (
                    !isUploading && (
                    <TableRow>
                        <TableCell colSpan={5} className="h-24 text-center">
                        This folder is empty.
                        </TableCell>
                    </TableRow>
                    )
                    )}
                </TableBody>
                </Table>
            ) : (
                <div className={cn("grid gap-4", gridClasses)}>
                    {Object.entries(processingFiles).map(([tempId, { fileName, progress }]) => (
                        <Card key={tempId} className="flex flex-col justify-between animate-pulse">
                            <CardHeader className="p-2 flex-row items-center gap-2">
                                <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                                    <Loader2 className="w-6 h-6 text-muted-foreground animate-spin" />
                                </div>
                                <CardTitle className="text-sm font-medium truncate flex-1">{fileName}</CardTitle>
                            </CardHeader>
                            <CardContent className="p-2 text-xs text-muted-foreground">
                                Uploading... {Math.round(progress)}%
                            </CardContent>
                        </Card>
                    ))}
                    {isLoading && !isUploading ? (
                        [...Array(6)].map((_, i) => (
                            <Card key={i}><CardContent className="p-2"><Skeleton className="h-28 w-full" /></CardContent></Card>
                        ))
                    ) : filteredItems.length > 0 ? (
                        filteredItems.map(item => 'fileName' in item ? (
                            <Card key={item.id} className="group relative">
                                <div className="absolute top-1 right-1 z-10">{renderItemActions(item)}</div>
                                <CardContent className="p-0">
                                    <div className="aspect-square w-full rounded-t-lg bg-muted flex items-center justify-center overflow-hidden">
                                    {item.fileType.startsWith("image/") ? (
                                        <Image src={item.storageLocation} alt={`Preview of ${item.fileName}`} fill className="object-cover" />
                                    ) : (
                                        <FileIconComponent fileType={item.fileType} className="w-12 h-12 text-muted-foreground" />
                                    )}
                                    </div>
                                </CardContent>
                                <div className="p-2">
                                    <p className="text-sm font-medium truncate">{item.fileName}</p>
                                    <p className="text-xs text-muted-foreground">{formatBytes(item.fileSize)}</p>
                                </div>
                            </Card>
                        ) : (
                            <Card key={item.id} onDoubleClick={() => setCurrentPath(`${item.path}${item.name}/`)} className="cursor-pointer transition-all hover:bg-muted/50 group">
                                <div className="absolute top-1 right-1 z-10">
                                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); /* TODO */ }}>
                                        <MoreVertical className="h-4 w-4" />
                                    </Button>
                                </div>
                                <CardContent className="p-2 flex flex-col items-center justify-center gap-2 aspect-square">
                                    <FolderIcon className="w-16 h-16 text-muted-foreground" />
                                    <p className="text-sm font-medium text-center truncate w-full">{item.name}</p>
                                </CardContent>
                            </Card>
                        ))
                    ) : (
                        !isUploading && (
                            <div className="col-span-full text-center py-12">This folder is empty.</div>
                        )
                    )}
                </div>
            )}
          </CardContent>
        </Card>
      </main>
      
      <AlertDialog open={!!fileToDelete} onOpenChange={(open) => !open && setFileToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the file <span className="font-semibold">{fileToDelete?.fileName}</span>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={isCreateFolderOpen} onOpenChange={setCreateFolderOpen}>
        <DialogContent>
            <DialogHeader>
              <DialogTitle>Create New Folder</DialogTitle>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-4 items-center gap-4">
                  <Label htmlFor="folder-name" className="text-right">Name</Label>
                  <Input id="folder-name" value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} className="col-span-3" />
              </div>
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="secondary">Cancel</Button>
              </DialogClose>
              <Button type="button" onClick={handleCreateFolder} disabled={!newFolderName.trim()}>Create</Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>
      
      <Dialog open={!!fileToMove} onOpenChange={(open) => !open && setFileToMove(null)}>
          <DialogContent>
              <DialogHeader>
                  <DialogTitle>Move {fileToMove?.fileName}</DialogTitle>
              </DialogHeader>
              <div className="py-4">
                <p className="mb-4">Select a destination folder:</p>
                <div className="max-h-64 overflow-y-auto rounded-md border">
                  <div onClick={() => handleMoveFile('/')} className="p-2 hover:bg-accent cursor-pointer flex items-center gap-2">
                    <FolderIcon className="h-5 w-5" /> Home
                  </div>
                  {allFolders?.map(folder => (
                    <div key={folder.id} onClick={() => handleMoveFile(`${folder.path}${folder.name}/`)} className="p-2 hover:bg-accent cursor-pointer flex items-center gap-2">
                      <FolderIcon className="h-5 w-5" /> {folder.path}{folder.name}
                    </div>
                  ))}
                </div>
              </div>
          </DialogContent>
      </Dialog>
    </div>
  );
}
