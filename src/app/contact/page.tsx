
"use client";

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { toast } from '@/hooks/use-toast';
import { FileIcon as FileIconLogo, Paperclip } from 'lucide-react';
import Link from 'next/link';
import { addDocumentNonBlocking, useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, Timestamp } from 'firebase/firestore';
import { getStorage, ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { ContactMessage } from '@/lib/types';
import { format } from 'date-fns';
import { Label } from '@/components/ui/label';

const formSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  email: z.string().email({ message: 'Please enter a valid email address.' }),
  message: z.string().min(10, { message: 'Message must be at least 10 characters.' }),
  attachment: z.any().optional(),
});

export default function ContactPage() {
  const firestore = useFirestore();
  const messagesCollectionRef = useMemoFirebase(() => firestore ? collection(firestore, 'tform-contact-messages') : null, [firestore]);
  const { data: messages, isLoading } = useCollection<ContactMessage>(messagesCollectionRef);
  
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      email: '',
      message: '',
    },
  });
  
  const attachmentRef = form.register("attachment");

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!messagesCollectionRef) {
      toast({
        variant: 'destructive',
        title: 'Uh oh! Something went wrong.',
        description: 'Firestore is not available.',
      });
      return;
    }

    try {
      const messageId = `msg-${Date.now()}`;
      const newMessage: Omit<ContactMessage, 'id' | 'submittedAt'> = {
        name: values.name,
        email: values.email,
        message: values.message,
      };

      const fileList = values.attachment as FileList | undefined;
      const file = fileList?.[0];


      if (file) {
        const storage = getStorage();
        const storagePath = `tform-contact-messages-attachments/${messageId}-${file.name}`;
        const storageRef = ref(storage, storagePath);
        const uploadTask = uploadBytesResumable(storageRef, file);

        uploadTask.on('state_changed',
          (snapshot) => {
            const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
            setUploadProgress(progress);
          },
          (error) => {
            console.error("Upload error:", error);
            toast({
              variant: "destructive",
              title: "Attachment Upload Failed",
              description: error.message || "Could not upload your file. Please try again.",
            });
            setUploadProgress(null);
          },
          async () => {
            const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
            (newMessage as ContactMessage).attachmentUrl = downloadURL;
            (newMessage as ContactMessage).attachmentFileName = file.name;
            
            saveMessage(messageId, newMessage as Omit<ContactMessage, 'id' | 'submittedAt'>);
            setUploadProgress(null);
          }
        );
      } else {
        saveMessage(messageId, newMessage);
      }
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Uh oh! Something went wrong.',
        description: error.message || 'There was a problem with your request.',
      });
    }
  }

  function saveMessage(id: string, messageData: Omit<ContactMessage, 'id' | 'submittedAt'>) {
    if (!messagesCollectionRef) return;
    
    const finalMessage: ContactMessage = {
      id,
      ...messageData,
      submittedAt: Timestamp.now(),
    };

    addDocumentNonBlocking(collection(messagesCollectionRef.firestore, 'tform-contact-messages'), finalMessage);

    toast({
      title: 'Message Sent!',
      description: "We've received your message and will get back to you soon.",
    });
    form.reset();
  }

  return (
    <div className="flex flex-col min-h-screen bg-background p-4 items-center">
      <div className="w-full max-w-4xl space-y-8">
        <div className="flex items-center justify-between self-start w-full">
            <div className="flex items-center gap-3">
              <FileIconLogo className="w-8 h-8 text-primary" />
              <h1 className="text-3xl font-bold text-primary">imgTform-0</h1>
            </div>
            <Button asChild variant="outline">
                <Link href="/">Back to Files</Link>
            </Button>
        </div>
        
        <div className="grid md:grid-cols-2 gap-8">
          <Card>
            <CardHeader>
              <CardTitle>Contact Us</CardTitle>
              <CardDescription>
                Have a question or feedback? Fill out the form below.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Name</FormLabel>
                        <FormControl>
                          <Input placeholder="Your Name" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <Input placeholder="your.email@example.com" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="message"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Message</FormLabel>
                        <FormControl>
                          <Textarea
                            placeholder="Tell us what's on your mind"
                            className="resize-none"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="attachment"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Attachment</FormLabel>
                        <FormControl>
                           <Input type="file" {...attachmentRef} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {uploadProgress !== null && (
                    <div className="space-y-2">
                        <Label>Uploading...</Label>
                        <Progress value={uploadProgress} className="w-full" />
                    </div>
                  )}

                  <Button type="submit" disabled={form.formState.isSubmitting || uploadProgress !== null}>
                    {uploadProgress !== null ? 'Uploading...' : 'Send Message'}
                  </Button>
                </form>
              </Form>
            </CardContent>
          </Card>
          
          <Card>
            <CardHeader>
              <CardTitle>Submitted Messages</CardTitle>
              <CardDescription>
                Here are the messages that have been submitted.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <p>Loading messages...</p>
              ) : messages && messages.length > 0 ? (
                <div className="space-y-4 max-h-[500px] overflow-y-auto">
                  {messages.sort((a, b) => b.submittedAt.toMillis() - a.submittedAt.toMillis()).map(message => (
                    <div key={message.id} className="p-4 border rounded-lg">
                      <div className="flex justify-between items-center mb-2">
                        <p className="font-semibold">{message.name} <span className="text-sm font-normal text-muted-foreground">&lt;{message.email}&gt;</span></p>
                        <p className="text-xs text-muted-foreground">{format(message.submittedAt.toDate(), 'PP p')}</p>
                      </div>
                      <p className="text-sm whitespace-pre-wrap">{message.message}</p>
                       {message.attachmentUrl && message.attachmentFileName && (
                        <div className="mt-2">
                          <a
                            href={message.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm text-accent-foreground bg-accent hover:bg-accent/90 rounded-md px-3 py-1 inline-flex items-center gap-2"
                          >
                            <Paperclip className="h-4 w-4" />
                            {message.attachmentFileName}
                          </a>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p>No messages have been submitted yet.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
