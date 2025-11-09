"use server";

import { suggestFileCategories, type SuggestedFileCategoriesInput } from "@/ai/flows/ai-suggested-file-categorization";

export async function getAiCategories(input: SuggestedFileCategoriesInput): Promise<string[]> {
  try {
    const result = await suggestFileCategories(input);
    return result.categories;
  } catch (error) {
    console.error("Error getting AI categories:", error);
    // Return a default or empty array in case of an error
    return ["Uncategorized"];
  }
}
