# Rinnai Control-R

Controle sus calentadores Rinnai Control-R desde Gladys, a través de la nube de Rinnai.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Rinnai Control-R** y haga clic en **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** e introduzca el **correo** y la **contraseña** de su cuenta de la app Rinnai Control-R (los mismos que en la app móvil). Si quiere, ajuste el intervalo de actualización (60 a 3600 s, 120 por defecto) y la duración de la recirculación (1 a 60 min, 10 por defecto). Guarde y use **Probar la conexión**: la integración indica cuántos calentadores ha encontrado. Sus credenciales se quedan en Gladys y solo se envían a la nube de Rinnai.

## Dispositivos

Vaya a **Integraciones → Rinnai Control-R → Descubrimiento** y añada sus calentadores. Cada uno tiene: **Encendido/apagado**, **Temperatura objetivo** (38 a 60 °C), **Calentamiento** (quemador encendido, solo lectura), **Temperatura de salida** (solo lectura) y, si el calentador está conectado a un circuito de recirculación, un interruptor **Recirculación** que pone en marcha la bomba durante la duración configurada. La nube de Rinnai trabaja en Fahrenheit: los valores se convierten a Celsius.

## Escenas y paneles

**Disparadores**: _Calentamiento iniciado o detenido_ (filtro por calentador y por cambio; variables: nombre, cambio, temperatura de salida) y _Desincrustación necesaria_.

**Acciones**: _Ajustar la temperatura del agua_, _Iniciar la recirculación_, _Detener la recirculación_ y _Actualizar los calentadores_.

**Widget**: _Calentadores_ muestra la temperatura de salida en directo, el estado de cada calentador (apagado, en reposo, calentando, desincrustación necesaria) y botones para iniciar la recirculación y actualizar.

## Límites

La integración lee la nube de Rinnai (sin acceso local): necesita conexión a Internet y los estados están tan actualizados como el intervalo de actualización. Está pensada para Estados Unidos y Canadá, donde se vende el Control-R. Rinnai puede cambiar su nube sin previo aviso.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad de Gladys](https://community.gladysassistant.com) o abra un issue en el [repositorio de GitHub](https://github.com/gboulvin/gladys-rinnai-control-r/issues).
