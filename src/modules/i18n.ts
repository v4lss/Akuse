import Store from 'electron-store';

/**
 * Simple i18n: the English text is the key.
 *   t('Watch now')                       -> 'Ver ahora' (es) / 'Watch now' (en)
 *   t('Resume from Ep. {n}', { n: 3 })   -> 'Continuar desde el Ep. 3'
 * Changing the language reloads the window (see Settings).
 */

export type Language = 'es' | 'en';

export const LANGUAGES: { value: Language; label: string }[] = [
  { value: 'es', label: 'Español' },
  { value: 'en', label: 'English' },
];

const STORE = new Store();

export const getLanguage = (): Language =>
  (STORE.get('language') as Language) === 'en' ? 'en' : 'es';

export const setLanguage = (language: Language) =>
  STORE.set('language', language);

/** locale for dates (weekday names, times...) */
export const getLocale = () => (getLanguage() === 'es' ? 'es-MX' : 'en-US');

const ES: Record<string, string> = {
  // navbar
  Discover: 'Descubrir',
  Library: 'Biblioteca',
  Schedule: 'Calendario',
  Categories: 'Categorías',
  Profile: 'Perfil',
  'Clear filters': 'Borrar filtros',
  Previous: 'Anterior',
  Next: 'Siguiente',
  'Results for "{q}"': 'Resultados para "{q}"',
  Results: 'Resultados',
  'The search could not be completed.': 'No se pudo completar la búsqueda.',
  'Main menu': 'Menú principal',
  'Search anime': 'Buscar anime',
  'Clear search': 'Borrar búsqueda',
  'Slide {n}': 'Destacado {n}',
  'Try again': 'Reintentar',
  'This category could not be loaded.': 'No se pudo cargar esta categoría.',
  Search: 'Buscar',
  Settings: 'Ajustes',
  'Log-In': 'Iniciar sesión',
  Login: 'Iniciar sesión',
  'Insert auth code': 'Insertar código',
  'Mute': 'Silenciar',
  'Unmute': 'Activar sonido',
  'Pause': 'Pausar',
  'Play': 'Reproducir',
  'Next episode': 'Siguiente episodio',
  'Trending Movies': 'Películas en tendencia',
  'Most Popular Movies': 'Películas más populares',
  'Trending Hentai': 'Hentai en tendencia',
  'Most Popular Hentai': 'Hentai más popular',
  'Accept on the AniList page that just opened, copy the token it shows and paste it here.':
    'Acepta en la página de AniList que se acaba de abrir, copia el token que aparece y pégalo aquí.',
  'Login failed': 'No se pudo iniciar sesión',
  Sponsor: 'Apoyar',
  'Report a bug': 'Reportar un error',

  // home / library
  'Continue Watching': 'Seguir viendo',
  'Trending Now': 'Tendencias',
  'Most Popular': 'Más populares',
  'Your List': 'Tu lista',
  'Watch now': 'Ver ahora',
  'Watch again': 'Ver de nuevo',
  'More info': 'Más info',
  'Resume from Ep. {n}': 'Continuar desde el Ep. {n}',

  // anime page
  'Volume off': 'Silenciar',
  'Volume on': 'Activar sonido',
  Related: 'Relacionados',
  Recommended: 'Recomendados',
  'Remove from list': 'Quitar de la lista',
  'Add to list': 'Añadir a la lista',
  Completed: 'Completado',
  Dropped: 'Abandonado',
  'Show less': 'Ver menos',
  'Show more': 'Ver más',
  Adults: 'Adultos',
  'Released on: ': 'Estreno: ',
  'Genres: ': 'Géneros: ',
  'Other titles: ': 'Otros títulos: ',
  'Because you watched {title}': 'Porque viste {title}',
  Title: 'Título',
  Ecchi: 'Ecchi',
  'Mahou Shoujo': 'Chicas mágicas',
  Mecha: 'Mecha',
  Hentai: 'Hentai',
  Episodes: 'Episodios',
  Minutes: 'minutos',
  'Episode {n}': 'Episodio {n}',
  'Ep: {n} - ': 'Ep: {n} - ',
  'No description available.': 'Sin descripción disponible.',
  Finished: 'Finalizado',
  Releasing: 'En emisión',
  Unreleased: 'Sin estrenar',
  Cancelled: 'Cancelado',
  Discontinued: 'Descontinuado',
  'TV Show': 'TV',
  'TV Short': 'TV corto',
  Movie: 'Película',
  Special: 'Especial',
  Music: 'Música',
  Sequel: 'Secuela',
  Prequel: 'Precuela',
  Character: 'Personaje',
  Alternative: 'Alternativo',
  'Side Story': 'Historia paralela',
  Parent: 'Historia principal',
  'Spin Off': 'Spin-off',
  Adaptation: 'Adaptación',
  January: 'enero',
  February: 'febrero',
  March: 'marzo',
  April: 'abril',
  May: 'mayo',
  June: 'junio',
  July: 'julio',
  August: 'agosto',
  September: 'septiembre',
  October: 'octubre',
  November: 'noviembre',
  December: 'diciembre',

  // modals
  'Insert authentication code': 'Insertar código de autenticación',
  'Authorization Code..': 'Código de autorización...',
  "Whether you're using an AppImage or you're in a Development environment, paste here your authentication code to log-in.":
    'Si usas un AppImage o estás en modo desarrollo, pega aquí tu código de autenticación para iniciar sesión.',
  'A new version of Akuse is available. Update and wait for it to finish to download the latest changes.':
    'Hay una nueva versión de Akuse. Actualiza y espera a que termine de descargar los últimos cambios.',
  'Every contribution is most welcome and supports the development and maintenance of this project.':
    'Cualquier aporte es bienvenido y ayuda al desarrollo y mantenimiento de este proyecto.',
  Download: 'Descargar',
  Donate: 'Donar',
  'Episode {n} is not available in Latin Spanish on AnimeAV1 or LatAnime. Try "AnimeAV1 (Sub Español)".':
    'El episodio {n} no está en latino en AnimeAV1 ni en LatAnime. Prueba con "AnimeAV1 (Sub Español)".',
  'Language:': 'Idioma:',
  Audio: 'Audio',
  'Latin Spanish dub': 'Doblaje latino',
  'Spanish subtitles': 'Sub español',
  'Episode {n} is not dubbed in Latin Spanish: playing it subtitled.':
    'El episodio {n} no tiene doblaje latino: se reproduce subtitulado.',
  'Preferred language (each series can change it)':
    'Idioma preferido (cada serie se puede cambiar)',
  // Discord status
  '🌸 Watch anime without ads.': '🌸 Mira anime sin anuncios.',
  'Download Akuse': 'Descargar Akuse',
  'Download app': 'Descargar app',
  'Watching {title}': 'Viendo {title}',
  'S{season} · Ep. {n}': 'T{season} · Ep. {n}',
  'On a trip with the Survey Corps.': 'De expedición con la Legión de Reconocimiento.',
  'Honing Nen abilities.': 'Perfeccionando sus habilidades Nen.',
  'Getting the Hunter License.': 'Sacando la Licencia de Cazador.',
  'Looking for the One Piece.': 'Buscando el One Piece.',
  'Training to become the Hokage.': 'Entrenando para ser Hokage.',
  'On a mission with the Hashiras.': 'De misión con los Pilares.',
  'Eating apples with Ryuk.': 'Comiendo manzanas con Ryuk.',
  'Exploring The Abyss.': 'Explorando el Abismo.',
  'Training with Saitama.': 'Entrenando con Saitama.',
  'Rebuilding civilization.': 'Reconstruyendo la civilización.',
  'Playing poker in Egypt.': 'Jugando póker en Egipto.',
  'Watching a movie with Makima.': 'Viendo una película con Makima.',
  'Attempting to summon Mahoraga.': 'Intentando invocar a Mahoraga.',
  'Fighting aliens with turbo-granny.': 'Peleando contra aliens con la Turbo Abuela.',
  'Entering the flow state with Rin.': 'Entrando en el flow con Rin.',
  'Planning the perfect move with L.': 'Planeando la jugada perfecta con L.',
  'Collecting cards in Greed Island.': 'Coleccionando cartas en Greed Island.',
  'This video could not be loaded. Try the other language.':
    'No se pudo cargar este vídeo. Prueba con el otro idioma.',
  'This source offers only this quality': 'Esta fuente solo ofrece esta calidad',
  'Episode {n} was not found in this source.':
    'No se encontró el episodio {n} en esta fuente.',
  'Select source': 'Elegir fuente',
  'Auto-matches AniList titles to provider titles.':
    'Empareja automáticamente los títulos de AniList con los de la fuente.',
  'If incorrect or missing, use the search bar.':
    'Si es incorrecto o no aparece, usa la barra de búsqueda.',
  'Search manually by title...': 'Buscar manualmente por título...',
  'No matching results. Please try searching again.':
    'No hay resultados. Prueba a buscar de nuevo.',
  'Title: ': 'Título: ',
  'Id: ': 'Id: ',
  'New update available': 'Nueva actualización disponible',
  "What's new": 'Novedades',
  Fixes: 'Arreglos',
  Note: 'Nota',
  'The server was failing. Switched to another one.':
    'El servidor fallaba. Se cambió a otro.',
  'Support this app!': '¡Apoya esta app!',
  'Log Out': 'Cerrar sesión',
  'Create account': 'Crear cuenta',
  'Recover password': 'Recuperar contraseña',
  'New password': 'Nueva contraseña',
  'Send code': 'Enviar código',
  'Save password': 'Guardar contraseña',
  'Code from the email': 'Código del correo',
  'I forgot my password': 'Olvidé mi contraseña',
  'Back to log in': 'Volver a iniciar sesión',
  'If that email has an account, we sent it a code.':
    'Si ese correo tiene cuenta, le enviamos un código. Revisa también la carpeta de spam.',
  'Account created. Open the email we sent you, press the button, then log in here.':
    'Cuenta creada. Abre el correo que te enviamos, toca el botón y luego inicia sesión aquí. Revisa también la carpeta de spam.',
  'Your email is not confirmed yet. We sent you the email again.':
    'Tu correo aún no está confirmado. Te enviamos el correo otra vez.',
  'For security purposes, you can only request this after 60 seconds.':
    'Espera un minuto antes de pedir otro correo.',
  'Token has expired or is invalid': 'El código no es válido. Revisa que esté bien escrito o pide uno nuevo.',
  'New password should be different from the old password.':
    'La nueva contraseña tiene que ser distinta de la anterior.',
  'Email rate limit exceeded': 'Se enviaron demasiados correos. Prueba de nuevo en un rato.',
  'Could not load your profile.': 'No se pudo cargar tu perfil.',
  'Change photo': 'Cambiar foto',
  'Uploading...': 'Subiendo...',
  'Photo updated.': 'Foto actualizada.',
  'Name updated.': 'Nombre actualizado.',
  'Password changed.': 'Contraseña cambiada.',
  Save: 'Guardar',
  Change: 'Cambiar',
  'Use a PNG, JPG, WEBP or GIF image.': 'Usa una imagen PNG, JPG, WEBP o GIF.',
  'The image must be under 2 MB.': 'La imagen tiene que pesar menos de 2 MB.',
  Username: 'Nombre de usuario',
  Email: 'Correo',
  Password: 'Contraseña',
  'Please wait...': 'Un momento...',
  'I already have an account': 'Ya tengo cuenta',
  "I don't have an account": 'No tengo cuenta',
  'Invalid login credentials': 'El correo o la contraseña no son correctos.',
  'Email not confirmed': 'Todavía no confirmaste tu correo. Abre el enlace que te enviamos.',
  'User already registered': 'Ya existe una cuenta con ese correo.',
  'Password should be at least 8 characters.': 'La contraseña debe tener al menos 8 caracteres.',
  'Unable to validate email address: invalid format': 'El correo no es válido.',
  'Are you sure you want to log out?': '¿Seguro que quieres cerrar sesión?',

  // player
  'Picture-in-Picture': 'Imagen en imagen',
  'Exit Fullscreen': 'Salir de pantalla completa',
  'Enter Fullscreen': 'Pantalla completa',
  'Watching now': 'Viendo ahora',
  'Show Episodes': 'Ver episodios',
  'Previous Episode': 'Episodio anterior',
  'Next Episode': 'Siguiente episodio',
  'You are watching': 'Estás viendo',
  'Source not found.': 'No se encontró la fuente.',
  'Skip {name}': 'Saltar {name}',
  Intro: 'intro',
  Outro: 'ending',
  Recap: 'resumen',
  'Mixed Intro': 'intro',
  'Mixed Outro': 'ending',
  Quality: 'Calidad',
  Volume: 'Volumen',
  Speed: 'Velocidad',
  'Skip Time': 'Tiempo de salto',
  Subtitles: 'Subtítulos',
  'Intro Skip Time': 'Duración del salto de intro',

  // search
  'Search...': 'Buscar...',
  Year: 'Año',
  Clear: 'Limpiar',
  'No results found.': 'No se encontraron resultados.',
  'This anime is not in the sources yet. New releases can take a few days to be uploaded; you can also search for it by another title.':
    'Este anime todavía no está en las fuentes. Los estrenos pueden tardar unos días en subirse; también puedes buscarlo con otro título.',
  'The source is not responding. Try again in a few minutes.':
    'La fuente no responde. Inténtalo de nuevo en unos minutos.',
  'Most popular': 'Más populares',
  Genre: 'Género',
  Season: 'Temporada',
  Format: 'Formato',
  Sort: 'Ordenar',
  Any: 'Cualquiera',
  Action: 'Acción',
  Adventure: 'Aventura',
  Comedy: 'Comedia',
  Drama: 'Drama',
  Fantasy: 'Fantasía',
  Horror: 'Terror',
  Mystery: 'Misterio',
  Psychological: 'Psicológico',
  Romance: 'Romance',
  'Sci-Fi': 'Ciencia ficción',
  'Slice of Life': 'Recuentos de la vida',
  Sports: 'Deportes',
  Supernatural: 'Sobrenatural',
  Thriller: 'Suspenso',
  Winter: 'Invierno',
  Spring: 'Primavera',
  Summer: 'Verano',
  Fall: 'Otoño',
  'Release Date': 'Fecha de estreno',
  Score: 'Puntuación',
  Popularity: 'Popularidad',
  Trending: 'Tendencia',

  // settings
  'New!': '¡Nuevo!',
  General: 'General',
  Player: 'Reproductor',
  Appearance: 'Apariencia',
  'Sync & Storage': 'Sincronización y datos',
  Language: 'Idioma',
  'App language': 'Idioma de la app',
  'Light mode (disables some data fetching, which can help avoid issues for slow connections).':
    'Modo ligero (carga menos datos, útil con conexiones lentas).',
  'Show 18+ content': 'Mostrar contenido +18',
  'Autoplay next episode': 'Reproducir automáticamente el siguiente episodio',
  'Select the duration of the default intro skip (in seconds)':
    'Duración del salto de intro por defecto (en segundos)',
  'Select the amount you want to skip using the arrows (in seconds)':
    'Segundos que se adelantan o retroceden con las flechas',
  'Display the video duration instead of the remaining time.':
    'Mostrar la duración del video en lugar del tiempo restante.',
  'Episodes Per Page': 'Episodios por página',
  'Update AniList progress and lists automatically':
    'Actualizar el progreso y las listas de AniList automáticamente',
  'Clear local history': 'Borrar historial local',

  // schedule
  'Weekly Schedule': 'Calendario semanal',
  'This week': 'Esta semana',
  'Previous week': 'Semana anterior',
  'Next week': 'Semana siguiente',
  Today: 'Hoy',
  Aired: 'Estrenado',
  'Airs at {time}': 'Sale a las {time}',
  'Ep. {n}': 'Ep. {n}',
  'Nothing airs this day.': 'No sale nada este día.',
  'Only my list': 'Solo mi lista',
  'Could not load the schedule.': 'No se pudo cargar el calendario.',
};

const DICTIONARIES: Record<Language, Record<string, string>> = {
  es: ES,
  en: {},
};

export const t = (
  text: string,
  vars?: Record<string, string | number | undefined>,
): string => {
  const translated = DICTIONARIES[getLanguage()][text] ?? text;
  if (!vars) return translated;
  return translated.replace(/\{(\w+)\}/g, (match, key) =>
    vars[key] !== undefined ? String(vars[key]) : match,
  );
};
