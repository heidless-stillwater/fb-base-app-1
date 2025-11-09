'use server';
/**
 * @fileOverview This file contains the AI-powered file categorization flow.
 *
 * It allows users to upload files, have the AI analyze them, and automatically suggest categories
 * for better organization and easier retrieval.
 *
 * @module ai/flows/ai-suggested-file-categorization
 *
 * @exports {
 *   suggestFileCategories,
 *   SuggestedFileCategoriesInput,
 *   SuggestedFileCategoriesOutput,
 * }
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';

/**
 * Input type definition for the suggestFileCategories function.
 */
const SuggestedFileCategoriesInputSchema = z.object({
  fileDataUri: z
    .string()
    .describe(
      'The uploaded file data as a data URI that must include a MIME type and use Base64 encoding. Expected format: \'data:<mimetype>;base64,<encoded_data>\'.' // prettier-ignore
    ),
  fileName: z.string().describe('The name of the uploaded file.'),
});
export type SuggestedFileCategoriesInput = z.infer<typeof SuggestedFileCategoriesInputSchema>;

/**
 * Output type definition for the suggestFileCategories function.
 */
const SuggestedFileCategoriesOutputSchema = z.object({
  categories: z
    .array(z.string())
    .describe('An array of suggested categories for the uploaded file.'),
});
export type SuggestedFileCategoriesOutput = z.infer<typeof SuggestedFileCategoriesOutputSchema>;

/**
 * Orchestrates the process of analyzing an uploaded file and suggesting categories.
 * @param input - The file data and name to be analyzed.
 * @returns A promise that resolves with an array of suggested categories.
 */
export async function suggestFileCategories(
  input: SuggestedFileCategoriesInput
): Promise<SuggestedFileCategoriesOutput> {
  return suggestFileCategoriesFlow(input);
}

const suggestFileCategoriesPrompt = ai.definePrompt({
  name: 'suggestFileCategoriesPrompt',
  input: { schema: SuggestedFileCategoriesInputSchema },
  output: { schema: SuggestedFileCategoriesOutputSchema },
  prompt: `You are an AI assistant designed to suggest relevant categories for uploaded files.
  Analyze the content of the file (if possible) and the file name, and suggest a few categories that would help the user organize the file.
  Respond with a JSON array of categories.

  File Name: {{{fileName}}}
  File Data: {{media url=fileDataUri}}`,
});

const suggestFileCategoriesFlow = ai.defineFlow(
  {
    name: 'suggestFileCategoriesFlow',
    inputSchema: SuggestedFileCategoriesInputSchema,
    outputSchema: SuggestedFileCategoriesOutputSchema,
  },
  async input => {
    const { output } = await suggestFileCategoriesPrompt(input);
    return output!;
  }
);
