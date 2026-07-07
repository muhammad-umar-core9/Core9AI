import React, { useState } from 'react';
import {
  Box,
  Container,
  Typography,
  TextField,
  Button,
  Paper,
  Alert,
  AlertTitle,
} from '@mui/material';
import Header from '../components/Header';
import { BACKEND_URL } from '../config';

const CommandPrompt: React.FC = () => {
  const [commands, setCommands] = useState('');
  const [output, setOutput] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async () => {
    if (!commands.trim()) return;

    setIsLoading(true);
    setError(null);
    setOutput([]);

    try {
      const commandLines = commands.split('\n').filter(cmd => cmd.trim());
      
      // Validate all commands first
      for (const command of commandLines) {
        // Check if the command is a long-running process
        if (command.toLowerCase().includes('npm start') || 
            command.toLowerCase().includes('node server') ||
            command.toLowerCase().includes('nodemon')) {
          setError('This command appears to be a long-running process. Please use a terminal window instead.');
          setIsLoading(false);
          return;
        }
        if (command.toLowerCase().includes('rm ')){
          setError('This command is not allowed.');
          setIsLoading(false);
          return;
        }

        if (command.toLowerCase().includes('mkdir')){
          setError('This command is not allowed.');
          setIsLoading(false);
          return;
        }


        // Validate conda commands
       
      }

      // Send all commands in a single request
      const response = await fetch(`${BACKEND_URL}/api/execute-command`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ command: commands }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to execute commands');
      }

      const data = await response.json();
      
      // Add each command to the output with its result
      const outputLines = commands.split('\n').filter(cmd => cmd.trim());
      setOutput(prev => [
        ...prev,
        ...outputLines.map(cmd => `$ ${cmd}`),
        data.output
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <Header />
      <Container maxWidth="lg" sx={{ mt: 4 }}>
        <Paper sx={{ p: 3 }}>
          <Typography variant="h5" gutterBottom>
            Command Prompt
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Enter commands to execute. Each line will be treated as a separate command.
            Supported commands:
            <ul>
              <li>Conda commands</li>
              <li>Python scripts</li>
              <li>Basic shell commands</li>
            </ul>
          </Typography>

          <TextField
            fullWidth
            multiline
            rows={4}
            value={commands}
            onChange={(e) => setCommands(e.target.value)}
            placeholder="Enter commands here... (e.g., conda activate yolo)"
            variant="outlined"
            sx={{ mb: 2 }}
          />

          <Button
            variant="contained"
            onClick={handleSubmit}
            disabled={isLoading || !commands.trim()}
            sx={{ mb: 3 }}
          >
            {isLoading ? 'Executing...' : 'Execute Commands'}
          </Button>

          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              <AlertTitle>Error</AlertTitle>
              {error}
            </Alert>
          )}

          {output.length > 0 && (
            <Paper
              variant="outlined"
              sx={{
                p: 2,
                backgroundColor: '#f5f5f5',
                fontFamily: 'monospace',
                whiteSpace: 'pre-wrap',
              }}
            >
              {output.map((line, index) => (
                <div key={index}>{line}</div>
              ))}
            </Paper>
          )}
        </Paper>
      </Container>
    </>
  );
};

export default CommandPrompt; 