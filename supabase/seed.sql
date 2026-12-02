-- =====================================================================
-- Dados iniciais. Os produtos são EXEMPLOS editáveis pelo painel admin.
-- =====================================================================

insert into public.store_settings (key, value, is_public) values
  ('store_name', 'GUSSEN & GAL STORE', true),
  -- Recomendado: trocar por uma chave aleatória ou CNPJ (evita expor CPF).
  ('pix_key', '70419842659', true),
  -- Nome e cidade do recebedor: obrigatórios no QR Code PIX (máx. 25 e 15 caracteres, sem acento).
  -- Enquanto pix_merchant_city estiver vazio, o site mostra só a chave e o "copia e cola" fica oculto.
  ('pix_merchant_name', 'GUSSEN GAL STORE', true),
  ('pix_merchant_city', '', true),
  ('whatsapp_1_label', 'ATENDIMENTO 1', true),
  ('whatsapp_1_number', '5532999369944', true),
  ('whatsapp_2_label', 'ATENDIMENTO 2', true),
  ('whatsapp_2_number', '5537999914777', true)
on conflict (key) do nothing;

insert into public.categories (slug, name, sort_order) values
  ('configuracoes', 'Configurações', 1),
  ('coaching', 'Coaching', 2),
  ('design', 'Design', 3),
  ('outros', 'Outros', 4)
on conflict (slug) do nothing;

insert into public.products (slug, name, description, price_cents, category_id, compatibility, delivery_instructions, sort_order)
select v.slug, v.name, v.description, v.price_cents, c.id, v.compatibility, v.delivery, v.sort_order
from (values
  ('sensibilidade-android', 'Sensibilidade Personalizada Android',
   'Ajuste de sensibilidade, DPI e configurações gráficas feito para o seu aparelho e estilo de jogo.',
   1050, 'configuracoes', 'Android. Informe o modelo do aparelho no WhatsApp.',
   'Após a confirmação do pagamento, enviamos o arquivo de configuração e um vídeo explicando cada ajuste.', 1),
  ('sensibilidade-ios', 'Sensibilidade Personalizada iOS',
   'Ajuste de sensibilidade e configurações gráficas para iPhone e iPad.',
   1050, 'configuracoes', 'iOS. Informe o modelo do aparelho no WhatsApp.',
   'Após a confirmação do pagamento, enviamos as configurações e um vídeo explicando cada ajuste.', 2),
  ('hud-personalizado', 'Layout de HUD Personalizado',
   'Posicionamento de botões pensado para 2, 3 ou 4 dedos, com prints de referência.',
   1490, 'configuracoes', 'Android e iOS.',
   'Entrega em até 24 h por WhatsApp, com imagens do layout.', 3),
  ('aula-coaching-1h', 'Aula de Coaching (1 hora)',
   'Aula ao vivo por chamada: movimentação, posicionamento, rotação e tomada de decisão.',
   3050, 'coaching', 'Qualquer plataforma. Necessário Discord ou WhatsApp.',
   'Agendamos o horário pelo WhatsApp após a confirmação do pagamento.', 4),
  ('analise-gameplay', 'Análise de Gameplay',
   'Envie um replay ou vídeo da sua partida e receba uma análise comentada com pontos de melhoria.',
   2050, 'coaching', 'Vídeo de até 20 minutos.',
   'Entrega da análise em até 48 h por WhatsApp.', 5),
  ('logo-guilda', 'Logo de Guilda',
   'Logo exclusiva para sua guilda em alta resolução, com fundo transparente.',
   1190, 'design', 'Arquivos PNG e JPG.',
   'Primeira versão em até 48 h, com 1 rodada de ajustes.', 6),
  ('thumbnail-video', 'Thumbnail para Vídeo',
   'Capa chamativa para YouTube, TikTok ou Kwai.',
   1000, 'design', 'PNG 1280x720 ou 1080x1920.',
   'Entrega em até 24 h por WhatsApp.', 7),
  ('overlay-live', 'Overlay para Live',
   'Moldura e alertas para transmissões no estilo gamer roxo neon.',
   1450, 'design', 'Compatível com OBS e Streamlabs.',
   'Entrega em até 72 h com instruções de instalação.', 8)
) as v(slug, name, description, price_cents, cat, compatibility, delivery, sort_order)
join public.categories c on c.slug = v.cat
on conflict (slug) do nothing;
