import { Page } from '@familyadmin/shared/design/Page';
import { RecipeForm } from '@/components/recipes/RecipeForm';

export default function NewRecipePage() {
  return (
    <Page narrow title="Neues Rezept" back={{ label: 'Rezepte', href: '/recipes' }}>
      <RecipeForm />
    </Page>
  );
}
